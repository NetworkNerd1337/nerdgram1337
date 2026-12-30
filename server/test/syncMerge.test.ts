import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetSyncForTests, syncLoopsActive } from "../src/sync/engine.js";
import { foldNames } from "./foldedNames.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import {
  CLIENT_ID,
  HOST,
  blobAt,
  clearSyncTestEnv,
  commitManyOnRemote,
  filesAt,
  headOf,
  installGithub,
  json,
  logMessages,
  makeApp,
  mmd,
  seedBare,
  setSyncTestEnv,
  startGitHttp,
  waitFor,
  type LocalGit,
} from "./syncHelpers.js";

/** What a pull, a connect, and a conflict choice do to the files on both sides. */
describe("GitHub sync merges", () => {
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
  const write = async (file: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), text);
  };
  const local = (file: string) => fs.readFile(path.join(dir, file), "utf8").catch(() => null);

  async function connect(options: { existing?: boolean } = {}) {
    installGithub(remote.url, options.existing ? { empty: false, create: "taken" } : undefined);
    await post("/api/sync/client-id", { clientId: CLIENT_ID });
    await post("/api/sync/device/start");
    await waitFor(async () => (await request(app).get("/api/sync/status").set("Host", HOST)).body.tokenSource === "file");
    const connected = await post("/api/sync/connect", options.existing ? { confirmNonEmpty: true } : {});
    expect(connected.status).toBe(200);
    return connected.body;
  }

  it("brings in the other GitHub changes once every conflict is chosen", async () => {
    for (const name of ["A", "B", "C"]) await write(`${name}.mmd`, mmd("one"));
    await connect();
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA"), "B.mmd": mmd("gitB"), "C.mmd": mmd("gitC"), "New.mmd": mmd("new") });
    await write("A.mmd", mmd("mineA"));
    await write("C.mmd", mmd("mineC"));
    const pulled = await post("/api/sync/pull");
    expect(pulled.body.conflicts.map((item: { path: string }) => item.path)).toEqual(["A.mmd", "C.mmd"]);
    expect(await local("B.mmd")).toBe(mmd("one"));

    const first = await post("/api/sync/resolve", { choices: [{ path: "A.mmd", choice: "local" }] });
    expect(first.body.conflicts.map((item: { path: string }) => item.path)).toEqual(["C.mmd"]);
    const now = await post("/api/sync/now");
    expect(now.body.error.code).toBe("conflicts");
    // A pull in the middle does not ask about A again.
    const again = await post("/api/sync/pull");
    expect(again.body.conflicts.map((item: { path: string }) => item.path)).toEqual(["C.mmd"]);

    const done = await post("/api/sync/resolve", { choices: [{ path: "C.mmd", choice: "remote" }] });
    expect(done.body.conflicts).toEqual([]);
    expect(done.body.error).toBeNull();
    const want = { "A.mmd": mmd("mineA"), "B.mmd": mmd("gitB"), "C.mmd": mmd("gitC"), "New.mmd": mmd("new") };
    for (const [file, text] of Object.entries(want)) {
      expect([file, await local(file)]).toEqual([file, text]);
      expect([file, await blobAt(remote.bare, file)]).toEqual([file, text]);
    }
  });

  it("asks again when a file changes while a conflict is open", async () => {
    await write("A.mmd", mmd("one"));
    await write("B.mmd", mmd("one"));
    await connect();
    await commitManyOnRemote(remote.url, { "A.mmd": mmd("gitA"), "B.mmd": mmd("gitB") });
    await write("A.mmd", mmd("mineA"));
    await post("/api/sync/pull");
    await write("B.mmd", mmd("mineB"));
    const next = await post("/api/sync/resolve", { choices: [{ path: "A.mmd", choice: "remote" }] });
    expect(next.body.conflicts.map((item: { path: string }) => item.path)).toEqual(["B.mmd"]);
    expect(await local("B.mmd")).toBe(mmd("mineB"));
  });

  it("combines both sides when it connects to a repository that has files", async () => {
    await seedBare(remote.url, "Old.mmd", mmd("old"));
    await commitManyOnRemote(remote.url, { "Both.mmd": mmd("git"), "Same.mmd": mmd("same"), LICENSE: "MIT\n" });
    await write("Mine.mmd", mmd("mine"));
    await write("Both.mmd", mmd("here"));
    await write("Same.mmd", mmd("same"));
    const body = await connect({ existing: true });
    expect(body.enabled).toBe(true);
    expect(body.conflicts.map((item: { path: string }) => item.path)).toEqual(["Both.mmd"]);
    expect((await post("/api/sync/resolve", { choices: [{ path: "Both.mmd", choice: "both" }] })).body.error).toBeNull();
    expect((await filesAt(remote.bare)).sort()).toEqual(["Both (from GitHub).mmd", "Both.mmd", "LICENSE", "Mine.mmd", "Old.mmd", "Same.mmd"]);
    expect(await local("Old.mmd")).toBe(mmd("old"));
    expect(await local("Both.mmd")).toBe(mmd("here"));
    expect(await local("LICENSE")).toBeNull();
  });

  it("restores a library to an empty folder without adding a commit", async () => {
    await seedBare(remote.url, "Old.mmd", mmd("old"));
    const before = await headOf(remote.bare);
    const body = await connect({ existing: true });
    expect(body.error).toBeNull();
    expect(await local("Old.mmd")).toBe(mmd("old"));
    await post("/api/sync/now");
    expect(await headOf(remote.bare)).toBe(before);
  });

  it("starts a new mirror when the hidden one is gone", async () => {
    await write("A.mmd", mmd("one"));
    await connect();
    await fs.rm(path.join(dir, ".nerdgram-git"), { recursive: true });
    await write("B.mmd", mmd("two"));
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    expect(await filesAt(remote.bare)).toEqual(expect.arrayContaining(["A.mmd", "B.mmd", "README.md"]));
  });

  it("finishes a delete from GitHub for a linked diagram and one with data", async () => {
    await write("Link.mmd", 'flowchart LR\n  A-->B\n  click A "Target.mmd"\n');
    await write("Target.mmd", mmd("t"));
    await write("Data.mmd", mmd("d"));
    await write("Data.csv", "a,b\n");
    await write("Gone.csv", "a,b\n");
    await connect();
    await commitManyOnRemote(remote.url, { "Target.mmd": null, "Data.mmd": null, "Gone.csv": null, "Link.mmd": mmd("edited") });
    const pulled = await post("/api/sync/pull");
    expect([pulled.status, pulled.body.error]).toEqual([200, null]);
    expect(await local("Link.mmd")).toBe(mmd("edited"));
    expect(await local("Data.csv")).toBe("a,b\n");
    expect(await local("Gone.csv")).toBeNull();
    const trash = await request(app).get("/api/trash").set("Host", HOST);
    expect(trash.body.items.map((item: { originalPath: string }) => item.originalPath).sort()).toEqual(["Data.mmd", "Target.mmd"]);

    await write("Link.mmd", mmd("again"));
    await post("/api/sync/now");
    expect((await filesAt(remote.bare)).filter((file) => /mmd|csv/.test(file)).sort()).toEqual(["Data.csv", "Link.mmd"]);
    expect(await logMessages(remote.bare)).toHaveLength(3);
  });

  it("leaves files it does not own, and an edited README, as they are", async () => {
    await write("A.mmd", mmd("one"));
    await connect();
    const extra = { LICENSE: "MIT\n", "README.md": "# Mine\n", ".github/workflows/x.yml": "on: push\n", "docs/notes.txt": "hi\n" };
    await commitManyOnRemote(remote.url, { ...extra, ".gitattributes": null });
    // Fast-forward first, then a real merge.
    await post("/api/sync/pull");
    await write("A.mmd", mmd("two"));
    await post("/api/sync/now");
    await commitManyOnRemote(remote.url, { "docs/notes.txt": "edited\n" });
    await write("A.mmd", mmd("three"));
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    expect(await blobAt(remote.bare, "A.mmd")).toBe(mmd("three"));
    for (const [file, text] of Object.entries({ ...extra, "docs/notes.txt": "edited\n" })) {
      expect([file, await blobAt(remote.bare, file)]).toEqual([file, text]);
      expect(await local(file)).toBeNull();
    }
    expect(await filesAt(remote.bare)).not.toContain(".gitattributes");
  });

  it("keeps the file type when it keeps both copies", async () => {
    await write("Core.network.json", '{"a":1}\n');
    await connect();
    await commitManyOnRemote(remote.url, { "Core.network.json": '{"a":2}\n' });
    await write("Core.network.json", '{"a":3}\n');
    await post("/api/sync/pull");
    await post("/api/sync/resolve", { choices: [{ path: "Core.network.json", choice: "both" }] });
    expect(await local("Core (from GitHub).network.json")).toBe('{"a":2}\n');
  });

  it("sends on a pull what a refused push left behind, and says so until it is sent", async () => {
    await seedBare(remote.url, "Old.mmd", mmd("old"));
    const hook = path.join(remote.bare, "hooks", "update");
    await fs.writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    await write("Mine.mmd", mmd("mine"));
    const refused = await connect({ existing: true });
    expect(refused).toMatchObject({ enabled: true, pending: true, lastSyncAt: null, error: { code: "push_rejected" } });
    expect(await local("Old.mmd")).toBe(mmd("old"));

    const pulled = await post("/api/sync/pull");
    expect(pulled.body).toMatchObject({ pending: true, error: { code: "push_rejected" } });

    await fs.rm(hook);
    expect((await post("/api/sync/pull")).body).toMatchObject({ pending: false, error: null });
    expect(await blobAt(remote.bare, "Mine.mmd")).toBe(mmd("mine"));
  });

  describe("where names that differ only in capitals are one file", () => {
    let unfold = () => {};
    beforeEach(() => {
      unfold = foldNames(dir);
    });
    afterEach(() => unfold());

    const names = async (folder = "") => (await fs.readdir(path.join(dir, folder))).filter((name) => !name.startsWith(".")).sort();
    const paths = (body: { conflicts: { path: string }[] }) => body.conflicts.map((item) => item.path);
    const onServer = async () => (await filesAt(remote.bare)).filter((name) => name.endsWith(".mmd")).sort();

    it("connects, takes the spelling of the server, and sends its own files", async () => {
      await seedBare(remote.url, "Core.mmd", mmd("same"));
      await commitManyOnRemote(remote.url, { "Sites/A.mmd": mmd("a") });
      await write("core.mmd", mmd("same"));
      await write("sites/B.mmd", mmd("b"));
      const body = await connect({ existing: true });
      expect(body).toMatchObject({ error: null, conflicts: [], pending: false });
      expect(await names()).toEqual(["Core.mmd", "Sites"]);
      expect(await names("Sites")).toEqual(["A.mmd", "B.mmd"]);
      expect(await onServer()).toEqual(["Core.mmd", "Sites/A.mmd", "Sites/B.mmd"]);
      const head = await headOf(remote.bare);
      expect((await post("/api/sync/pull")).body.error).toBeNull();
      expect(await headOf(remote.bare)).toBe(head);
    });

    it("asks when the contents differ, and each choice leaves one spelling", async () => {
      await seedBare(remote.url, "One.mmd", mmd("git1"));
      await commitManyOnRemote(remote.url, { "Two.mmd": mmd("git2"), "Three.mmd": mmd("git3") });
      for (const [file, text] of [["one.mmd", "mine1"], ["two.mmd", "mine2"], ["three.mmd", "mine3"]]) await write(file, mmd(text));
      expect(paths(await connect({ existing: true }))).toEqual(["One.mmd", "Three.mmd", "Two.mmd"]);
      expect(await names()).toEqual(["one.mmd", "three.mmd", "two.mmd"]);
      const done = await post("/api/sync/resolve", {
        choices: [
          { path: "One.mmd", choice: "local" },
          { path: "Two.mmd", choice: "remote" },
          { path: "Three.mmd", choice: "both" },
        ],
      });
      expect(done.body).toMatchObject({ conflicts: [], error: null, pending: false });
      const want = { "One.mmd": "mine1", "Three (from GitHub).mmd": "git3", "Three.mmd": "mine3", "Two.mmd": "git2" };
      expect(await names()).toEqual(Object.keys(want));
      expect(await onServer()).toEqual(Object.keys(want));
      for (const [file, text] of Object.entries(want)) {
        expect([file, await local(file), await blobAt(remote.bare, file)]).toEqual([file, mmd(text), mmd(text)]);
      }
    });

    it("follows a rename on the server that changes only capitals, and keeps an edit made there", async () => {
      await write("core.mmd", mmd("one"));
      await write("other.mmd", mmd("one"));
      await connect();
      await commitManyOnRemote(remote.url, { "core.mmd": null, "Core.mmd": mmd("two"), "other.mmd": null, "Other.mmd": mmd("one") });
      expect((await post("/api/sync/pull")).body).toMatchObject({ error: null, conflicts: [] });
      expect(await names()).toEqual(["Core.mmd", "Other.mmd"]);
      expect(await local("Core.mmd")).toBe(mmd("two"));
      expect(await onServer()).toEqual(["Core.mmd", "Other.mmd"]);
    });

    it("sends a rename made here that changes only capitals", async () => {
      await write("core.mmd", mmd("one"));
      await write("sites/A.mmd", mmd("a"));
      await connect();
      await fs.rename(path.join(dir, "core.mmd"), path.join(dir, "Core.mmd"));
      await fs.rename(path.join(dir, "sites"), path.join(dir, "Sites"));
      expect((await post("/api/sync/now")).body.error).toBeNull();
      expect(await onServer()).toEqual(["Core.mmd", "Sites/A.mmd"]);
      await commitManyOnRemote(remote.url, { "New.mmd": mmd("new") });
      expect((await post("/api/sync/pull")).body.error).toBeNull();
      expect(await onServer()).toEqual(["Core.mmd", "New.mmd", "Sites/A.mmd"]);
      expect(await names()).toEqual(["Core.mmd", "New.mmd", "Sites"]);
    });

    it("waits to change a name while the file is open", async () => {
      await seedBare(remote.url, "Core.mmd", mmd("same"));
      await write("core.mmd", mmd("same"));
      const held = await post("/api/lock", { path: "core.mmd", sessionId: "editor-1" });
      expect((await connect({ existing: true }))).toMatchObject({ error: null, conflicts: [], waiting: ["core.mmd"] });
      expect(await names()).toEqual(["core.mmd"]);
      await post("/api/lock/release", { path: "core.mmd", token: held.body.token });
      expect((await post("/api/sync/pull")).body).toMatchObject({ error: null, waiting: [] });
      expect(await names()).toEqual(["Core.mmd"]);
    });

    it("names two files on the server that cannot both be kept here, and keeps checking", async () => {
      await seedBare(remote.url, "Core.mmd", mmd("one"));
      await commitManyOnRemote(remote.url, { "core.mmd": mmd("two") });
      await write("Mine.mmd", mmd("mine"));
      process.env.NERDGRAM_SYNC_RECONCILE_MS = "60000";
      const body = await connect({ existing: true });
      expect(body.error.code).toBe("name_clash");
      expect(body.error.message).toContain("Core.mmd and core.mmd");
      expect(await names()).toEqual(["Mine.mmd"]);
      expect(syncLoopsActive().reconcile).toBe(true);
      await commitManyOnRemote(remote.url, { "core.mmd": null, "Edge.mmd": mmd("two") });
      expect((await post("/api/sync/pull")).body.error).toBeNull();
      expect(await onServer()).toEqual(["Core.mmd", "Edge.mmd", "Mine.mmd"]);
    });
  });
});
