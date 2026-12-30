import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { main as runCli } from "../src/cli.js";
import { resetSyncForTests, startSyncLoopsIfEnabled } from "../src/sync/engine.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import {
  CLIENT_ID,
  HOST,
  blobAt,
  clearSyncTestEnv,
  commitManyOnRemote,
  installGithub,
  json,
  lanAddress,
  makeApp,
  mmd,
  postLan,
  setSyncTestEnv,
  startGitHttp,
  waitFor,
  type LocalGit,
} from "./syncHelpers.js";

/** Changes that come in on their own, and when they stop. */
describe("automatic pull", () => {
  let dir = "";
  let cleanup = async () => {};
  let remote: LocalGit;
  const app = makeApp();
  const logs = captureConsole();

  afterAll(() => logs.restore());

  beforeEach(async () => {
    await resetSyncForTests();
    ({ dir, cleanup } = await makeTempDataDir());
    setSyncTestEnv();
    remote = await startGitHttp();
  });

  afterEach(async () => {
    await resetSyncForTests();
    await remote.close();
    await cleanup();
    clearSyncTestEnv();
  });

  const post = (url: string, body: object = {}) => request(app).post(url).set(json).send(body);
  const get = async (url: string) => (await request(app).get(url).set("Host", HOST)).body;
  const write = (file: string, word: string) => fs.writeFile(path.join(dir, file), mmd(word));
  const local = (file: string) => fs.readFile(path.join(dir, file), "utf8").catch(() => null);
  const paths = (body: { conflicts: { path: string }[] }) => body.conflicts.map((item) => item.path);
  /** What the regular check does. */
  const tick = async () => (await post("/api/sync/now")).body;

  async function connect(files: string[]) {
    for (const file of files) await write(file, "one");
    installGithub(remote.url);
    await post("/api/sync/client-id", { clientId: CLIENT_ID });
    await post("/api/sync/device/start");
    await waitFor(async () => (await get("/api/sync/status")).tokenSource === "file");
    const connected = await post("/api/sync/connect");
    expect(connected.status).toBe(200);
    return connected.body;
  }

  let lock = "";
  async function open(file: string) {
    const held = await post("/api/lock", { path: file, sessionId: "editor-1" });
    expect(held.status).toBe(200);
    lock = held.body.token;
  }
  const close = (file: string) => post("/api/lock/release", { path: file, token: lock });

  it("is off until it is turned on, and then brings in changes", async () => {
    expect((await post("/api/sync/auto-pull", { enabled: true })).status).toBe(409);
    expect(await get("/api/sync/summary")).toMatchObject({ enabled: false, autoPull: false, conflicts: 0 });
    expect((await connect(["A.mmd"])).autoPull).toBe(false);
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA") });
    expect((await tick()).error.code).toBe("not_fast_forward");
    expect(await local("A.mmd")).toBe(mmd("one"));

    expect((await post("/api/sync/auto-pull", { enabled: "yes" })).status).toBe(400);
    const on = (await post("/api/sync/auto-pull", { enabled: true })).body;
    expect(on).toMatchObject({ autoPull: true, error: null, conflicts: [], behind: 0 });
    expect(await local("A.mmd")).toBe(mmd("gitA"));

    const before = (await get("/api/sync/summary")).lastPullAt;
    expect(before).toBeTruthy();
    await write("Mine.mmd", "mine");
    await commitManyOnRemote(remote.url, { "New.mmd": mmd("new") });
    expect((await tick()).error).toBeNull();
    expect(await local("New.mmd")).toBe(mmd("new"));
    expect(await blobAt(remote.bare, "Mine.mmd")).toBe(mmd("mine"));

    await post("/api/sync/auto-pull", { enabled: false });
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("later") });
    expect((await tick()).error.code).toBe("not_fast_forward");
    expect(await local("A.mmd")).toBe(mmd("gitA"));
  });

  it("changes nothing during a conflict, keeps the list current, and resumes after the last choice", async () => {
    await connect(["A.mmd", "B.mmd", "C.mmd"]);
    await post("/api/sync/auto-pull", { enabled: true });
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA"), "B.mmd": mmd("gitB"), "C.mmd": mmd("gitC") });
    await write("A.mmd", "mineA");
    await write("B.mmd", "mineB");
    const paused = await tick();
    expect(paths(paused)).toEqual(["A.mmd", "B.mmd"]);
    expect(paused.error.code).toBe("conflicts");
    expect(await local("C.mmd")).toBe(mmd("one"));
    expect(await get("/api/sync/summary")).toMatchObject({ autoPull: true, conflicts: 2, error: { code: "conflicts" } });

    // A choice survives a newer commit to another file, and that file shows its newest version.
    await post("/api/sync/resolve", { choices: [{ path: "A.mmd", choice: "local" }] });
    await commitManyOnRemote(remote.url, { "B.mmd": mmd("gitB2") });
    const later = await tick();
    expect(paths(later)).toEqual(["B.mmd"]);
    expect(later.conflicts[0].remotePreview).toContain("gitB2");

    const done = (await post("/api/sync/resolve", { choices: [{ path: "B.mmd", choice: "remote" }] })).body;
    expect(done).toMatchObject({ conflicts: [], error: null, autoPull: true });
    expect([await local("A.mmd"), await local("B.mmd"), await local("C.mmd")]).toEqual([mmd("mineA"), mmd("gitB2"), mmd("gitC")]);

    await commitManyOnRemote(remote.url, { "C.mmd": mmd("resumed") });
    expect((await tick()).error).toBeNull();
    expect(await local("C.mmd")).toBe(mmd("resumed"));
  });

  it("asks again about a chosen file when the server changes it again", async () => {
    await connect(["A.mmd", "B.mmd"]);
    await post("/api/sync/auto-pull", { enabled: true });
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA"), "B.mmd": mmd("gitB") });
    await write("A.mmd", "mineA");
    await write("B.mmd", "mineB");
    await tick();
    await post("/api/sync/resolve", { choices: [{ path: "A.mmd", choice: "local" }] });
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA2") });
    expect(paths(await tick())).toEqual(["A.mmd", "B.mmd"]);
  });

  it("waits for an open file without a conflict, and asks only when it was edited too", async () => {
    await connect(["A.mmd", "B.mmd"]);
    await post("/api/sync/auto-pull", { enabled: true });
    await open("A.mmd");
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA"), "B.mmd": mmd("gitB") });
    const waiting = await tick();
    expect(waiting).toMatchObject({ conflicts: [], error: null, waiting: ["A.mmd"] });
    expect(await local("A.mmd")).toBe(mmd("one"));
    expect(await local("B.mmd")).toBe(mmd("one"));
    expect(await blobAt(remote.bare, "A.mmd")).toBe(mmd("gitA"));

    await close("A.mmd");
    expect(await tick()).toMatchObject({ conflicts: [], error: null, waiting: [] });
    expect(await local("A.mmd")).toBe(mmd("gitA"));
    expect(await local("B.mmd")).toBe(mmd("gitB"));

    await open("A.mmd");
    await write("A.mmd", "mineA");
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA2") });
    const conflicted = await tick();
    expect(conflicted.conflicts).toMatchObject([{ path: "A.mmd", locked: true }]);
    await close("A.mmd");
    // Closing it is enough. The list does not have to be read from the server again.
    expect((await get("/api/sync/status")).conflicts[0].locked).toBe(false);
    expect((await post("/api/sync/resolve", { choices: [{ path: "A.mmd", choice: "remote" }] })).body.conflicts).toEqual([]);
    expect(await local("A.mmd")).toBe(mmd("gitA2"));
  });

  it("keeps the setting after a restart and pulls soon after it", async () => {
    await connect(["A.mmd"]);
    await post("/api/sync/auto-pull", { enabled: true });
    await resetSyncForTests();
    installGithub(remote.url);
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA") });
    await startSyncLoopsIfEnabled();
    await waitFor(async () => (await local("A.mmd")) === mmd("gitA"));
    expect((await get("/api/sync/summary")).autoPull).toBe(true);
    await post("/api/sync/disable", { confirm: true });
    expect((await get("/api/sync/status")).autoPull).toBe(false);
  });

  it("can be turned on from another machine, as a browser does with Docker, and from the command line", async () => {
    await connect(["A.mmd"]);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const on = await postLan(lanAddress(), port, "/api/sync/auto-pull", JSON.stringify({ enabled: true }));
      expect(on.status).toBe(200);
      expect((await get("/api/sync/summary")).autoPull).toBe(true);

      let out = "";
      const io = { stdout: (text: string) => void (out += text), stderr: () => {}, env: { NERDGRAM_URL: `http://127.0.0.1:${port}` } };
      expect(await runCli(["sync", "auto-pull", "off"], io as never)).toBe(0);
      expect(out).toContain("Automatic pull: off");
      expect((await get("/api/sync/summary")).autoPull).toBe(false);
      expect(await runCli(["sync", "auto-pull", "maybe"], io as never)).not.toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
