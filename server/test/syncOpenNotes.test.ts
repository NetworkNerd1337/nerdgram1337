import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import git from "isomorphic-git";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { main as runCli } from "../src/cli.js";
import { resetSyncForTests, stopSyncForShutdown } from "../src/sync/engine.js";
import { deleteNoteRef, listNoteRefs, readNoteRef, writeNoteRef } from "../src/sync/openNoteRefs.js";
import { checkOpenNotes, NOTE_ABANDONED_MS, NOTE_STALE_MS, parseNote, resetOpenNotesForTests } from "../src/sync/openNotes.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import {
  CLIENT_ID,
  HOST,
  clearSyncTestEnv,
  commitManyOnRemote,
  fingerprint,
  headOf,
  installGithub,
  json,
  lanAddress,
  makeApp,
  mmd,
  nodeFs,
  postLan,
  runGit,
  setSyncTestEnv,
  startGitHttp,
  waitFor,
  type LocalGit,
} from "./syncHelpers.js";

const MINUTE = 60_000;
const PEER = "00000000000000aa";
/** One of each type that opens in an editor. */
const EVERY_TYPE = ["Core.mmd", "Cables.cablemap.json", "Lines.circuits.json", "Change.runbook.json", "Rack.racks.json", "Plan.ipplan.json"];

/** Notes that say which files are open, kept on the server away from the library and the branch. */
describe("open file warnings", () => {
  let dir = "";
  let cleanup = async () => {};
  let remote: LocalGit;
  let skew = 0;
  const app = makeApp();
  const logs = captureConsole();

  afterAll(() => logs.restore());

  beforeEach(async () => {
    await resetSyncForTests();
    ({ dir, cleanup } = await makeTempDataDir());
    setSyncTestEnv();
    remote = await startGitHttp();
    skew = 0;
    restart();
  });

  afterEach(async () => {
    await resetSyncForTests();
    await remote.close();
    await cleanup();
    clearSyncTestEnv();
  });

  /** A new process: nothing is remembered, and time can be moved. */
  const restart = () => resetOpenNotesForTests(() => Date.now() + skew);
  const post = (url: string, body: object = {}) => request(app).post(url).set(json).send(body);
  const get = async (url: string) => (await request(app).get(url).set("Host", HOST)).body;
  const elsewhere = async () => (await get("/api/sync/summary")).openElsewhere;
  const later = async (ms: number) => {
    skew += ms;
    await checkOpenNotes();
  };
  const noteText = (name: string, files: string[], at = Date.now() + skew) => JSON.stringify({ version: 1, name, at: new Date(at).toISOString(), files });
  const peerOpens = (name: string, files: string[], at?: number, id = PEER) => writeNoteRef(remote.url, id, noteText(name, files, at), () => {});
  const ownId = async () => (await fs.readFile(path.join(dir, ".meta/git-open-note-id"), "utf8")).trim();
  const ownNote = async () => {
    const id = await ownId().catch(() => "");
    return (await listNoteRefs(remote.url)).has(id) ? parseNote(await readNoteRef(remote.url, id)) : null;
  };

  const locks = new Map<string, string>();
  async function open(file: string) {
    const held = await post("/api/lock", { path: file, sessionId: "editor-1" });
    expect(held.status).toBe(200);
    locks.set(file, held.body.token);
  }
  const close = (file: string) => post("/api/lock/release", { path: file, token: locks.get(file) });

  async function connect(options: { warnings?: boolean; documents?: boolean } = {}) {
    await fs.writeFile(path.join(dir, "Core.mmd"), mmd("one"));
    installGithub(remote.url);
    await post("/api/sync/client-id", { clientId: CLIENT_ID });
    await post("/api/sync/device/start");
    await waitFor(async () => (await get("/api/sync/status")).tokenSource === "file");
    expect((await post("/api/sync/connect", { documents: options.documents !== false })).status).toBe(200);
    if (options.warnings === false) return;
    await post("/api/sync/auto-pull", { enabled: true });
    expect((await post("/api/sync/open-warnings", { enabled: true })).body).toMatchObject({ openWarnings: true, error: null });
  }

  it("needs automatic pull, is off until it is turned on, and sends nothing before that", async () => {
    expect((await post("/api/sync/open-warnings", { enabled: true })).status).toBe(409);
    await connect({ warnings: false });
    expect((await post("/api/sync/open-warnings", { enabled: true })).status).toBe(409);
    await post("/api/sync/auto-pull", { enabled: true });
    expect((await post("/api/sync/open-warnings", { enabled: "yes" })).status).toBe(400);
    await open("Core.mmd");
    await peerOpens("casey", ["Core.mmd"]);
    await checkOpenNotes();
    expect(await elsewhere()).toEqual({ state: "off", refused: false, files: [] });
    expect((await listNoteRefs(remote.url)).size).toBe(1);

    await post("/api/sync/open-warnings", { enabled: true });
    await checkOpenNotes();
    expect((await ownNote())?.files).toEqual(["Core.mmd"]);
    expect((await elsewhere()).files).toEqual([{ path: "Core.mmd", people: ["casey"], you: false }]);

    // Without automatic pull the warnings stop and the note goes, and the choice is kept.
    const off = (await post("/api/sync/auto-pull", { enabled: false })).body;
    expect(off).toMatchObject({ autoPull: false, openWarnings: true, openElsewhere: { state: "off" } });
    expect(await ownNote()).toBeNull();
    await post("/api/sync/auto-pull", { enabled: true });
    await checkOpenNotes();
    expect((await ownNote())?.files).toEqual(["Core.mmd"]);
    await post("/api/sync/open-warnings", { enabled: false });
    expect(await ownNote()).toBeNull();
  });

  it("covers every document type, and leaves the library, the branch, and the locks alone", async () => {
    await connect();
    const files = async () => new Map([...(await fingerprint(dir))].filter(([file]) => !file.startsWith(".meta/")));
    const library = await files();
    const head = await headOf(remote.bare);
    for (const file of EVERY_TYPE) await open(file);
    await peerOpens("casey", EVERY_TYPE);
    await checkOpenNotes();
    expect(await ownNote()).toMatchObject({ name: "octocat", files: [...EVERY_TYPE].sort() });
    expect((await elsewhere()).files.map((file: { path: string }) => file.path).sort()).toEqual([...EVERY_TYPE].sort());
    expect(await files()).toEqual(library);
    expect(await headOf(remote.bare)).toBe(head);

    // A teammate's note never blocks a lock here, and a local lock still answers 423.
    await close("Core.mmd");
    await open("Core.mmd");
    expect((await post("/api/lock", { path: "Core.mmd", sessionId: "editor-2" })).status).toBe(423);

    for (const file of EVERY_TYPE) await close(file);
    await checkOpenNotes();
    expect(await ownNote()).toBeNull();
    // Notes have no history, and a clone does not get them.
    const clone = path.join(dir, ".clone");
    await runGit(["clone", "-q", remote.bare, clone]);
    expect(await fs.readFile(path.join(clone, ".git/packed-refs"), "utf8")).not.toContain("nerdgram");
  });

  it("never names a file that this install does not sync", async () => {
    await connect({ documents: false });
    await open("Core.mmd");
    await open("Lines.circuits.json");
    await peerOpens("casey", ["Lines.circuits.json"]);
    await checkOpenNotes();
    expect((await ownNote())?.files).toEqual(["Core.mmd"]);
    expect((await elsewhere()).files).toEqual([]);
  });

  it("refreshes one note with no history, and only when it is due", async () => {
    await connect();
    await open("Core.mmd");
    await checkOpenNotes();
    const oid = async () => (await listNoteRefs(remote.url)).get(await ownId())!;
    const first = await oid();
    await later(MINUTE);
    expect(await oid()).toBe(first);
    await later(MINUTE);
    const second = await oid();
    expect(second).not.toBe(first);
    expect((await git.readCommit({ fs: nodeFs, gitdir: remote.bare, oid: second })).commit.parent).toEqual([]);
  });

  it("stops believing a note that is not refreshed, and believes it again when it is", async () => {
    await connect();
    await peerOpens("casey", ["Core.mmd"]);
    await checkOpenNotes();
    expect((await elsewhere()).files).toHaveLength(1);
    await later(NOTE_STALE_MS + 1);
    expect(await elsewhere()).toMatchObject({ state: "ok", files: [] });
    await peerOpens("casey", ["Core.mmd"]);
    await checkOpenNotes();
    expect((await elsewhere()).files).toHaveLength(1);
    await deleteNoteRef(remote.url, PEER, (await listNoteRefs(remote.url)).get(PEER)!);
    await checkOpenNotes();
    expect((await elsewhere()).files).toEqual([]);
  });

  it("does not depend on the other computer's clock", async () => {
    await connect();
    for (const wrong of [-3 * 60 * MINUTE, 3 * 60 * MINUTE]) {
      const id = wrong < 0 ? "00000000000000b1" : "00000000000000b2";
      const stamp = Date.now() + wrong;
      await peerOpens("casey", ["Core.mmd"], stamp, id);
      await checkOpenNotes();
      expect((await elsewhere()).files).toEqual([]);
      await peerOpens("casey", ["Core.mmd"], stamp + 2 * MINUTE, id);
      await checkOpenNotes();
      expect((await elsewhere()).files).toHaveLength(1);
      await later(NOTE_STALE_MS + 1);
      expect((await elsewhere()).files).toEqual([]);
    }
  });

  it("deletes a note whose computer never came back, but not one that was just refreshed", async () => {
    await connect();
    await peerOpens("casey", ["Core.mmd"], Date.now() - 2 * NOTE_ABANDONED_MS);
    await writeNoteRef(remote.url, "00000000000000cc", "not a note", () => {});
    await checkOpenNotes();
    await later(5 * MINUTE);
    expect((await listNoteRefs(remote.url)).size).toBe(2);
    await later(6 * MINUTE);
    expect([...(await listNoteRefs(remote.url)).keys()]).toEqual(["00000000000000cc"]);
    await later(NOTE_ABANDONED_MS);
    expect((await listNoteRefs(remote.url)).size).toBe(0);

    await peerOpens("casey", ["Core.mmd"]);
    const old = (await listNoteRefs(remote.url)).get(PEER)!;
    await peerOpens("casey", ["Core.mmd", "Other.mmd"]);
    expect(await deleteNoteRef(remote.url, PEER, old)).toBe(false);
    expect((await listNoteRefs(remote.url)).has(PEER)).toBe(true);
  });

  it("cleans up its own note after a crash, on a stop, and on disconnect", async () => {
    await connect();
    await open("Core.mmd");
    await checkOpenNotes();
    const id = await ownId();
    // A crash: the file is closed while nothing runs. The next start finds the old note.
    restart();
    await close("Core.mmd");
    await checkOpenNotes();
    expect((await listNoteRefs(remote.url)).size).toBe(0);

    await open("Core.mmd");
    await checkOpenNotes();
    expect([...(await listNoteRefs(remote.url)).keys()]).toEqual([id]);
    await stopSyncForShutdown();
    expect((await listNoteRefs(remote.url)).size).toBe(0);

    await checkOpenNotes();
    expect((await listNoteRefs(remote.url)).size).toBe(1);
    expect((await post("/api/sync/disable", { confirm: true })).status).toBe(200);
    expect((await listNoteRefs(remote.url)).size).toBe(0);
    await expect(ownId()).rejects.toThrow();
  });

  it("takes a new id when a copy of the data folder uses the same one", async () => {
    await connect();
    await open("Core.mmd");
    await checkOpenNotes();
    const id = await ownId();
    await peerOpens("casey", ["Other.mmd"], undefined, id);
    await checkOpenNotes();
    expect(await ownId()).not.toBe(id);
    expect((await ownNote())?.files).toEqual(["Core.mmd"]);
    expect((await elsewhere()).files).toEqual([{ path: "Other.mmd", people: ["casey"], you: false }]);
  });

  it("says it cannot check while the server is away, then leaves the rest to the conflict steps", async () => {
    await connect();
    await open("Core.mmd");
    await peerOpens("casey", ["Core.mmd"]);
    await checkOpenNotes();
    remote.setAccept("nobody");
    await later(MINUTE);
    expect((await elsewhere()).state).toBe("ok");
    await later(3 * MINUTE);
    expect(await elsewhere()).toEqual({ state: "unknown", refused: false, files: [] });
    // The notes never become a sync error.
    expect((await get("/api/sync/summary")).error).toBeNull();

    // Both sides changed the file while this computer was offline.
    remote.setAccept(null);
    await fs.writeFile(path.join(dir, "Core.mmd"), mmd("mine"));
    await commitManyOnRemote(remote.url, { "Core.mmd": mmd("theirs") });
    await checkOpenNotes();
    expect((await elsewhere()).state).toBe("ok");
    const synced = (await post("/api/sync/now")).body;
    expect(synced.error.code).toBe("conflicts");
    expect(synced.conflicts.map((item: { path: string }) => item.path)).toEqual(["Core.mmd"]);
    expect(await fs.readFile(path.join(dir, "Core.mmd"), "utf8")).toBe(mmd("mine"));
  });

  it("keeps syncing with a server that refuses the note, and says so", async () => {
    await connect();
    const hook = path.join(remote.bare, "hooks/update");
    await fs.writeFile(hook, '#!/bin/sh\ncase "$1" in refs/nerdgram/*) exit 1;; esac\n', { mode: 0o755 });
    await open("Core.mmd");
    await checkOpenNotes();
    expect(await elsewhere()).toMatchObject({ state: "ok", refused: true });
    await fs.writeFile(path.join(dir, "New.mmd"), mmd("new"));
    expect((await post("/api/sync/now")).body).toMatchObject({ error: null, ahead: 0 });
    await fs.rm(hook);
    await later(11 * MINUTE);
    expect(await elsewhere()).toMatchObject({ refused: false });
    expect((await ownNote())?.files).toEqual(["Core.mmd"]);
  });

  it("names the same account as you, and does not trust what a note says", async () => {
    await connect();
    await peerOpens("octocat", ["Core.mmd"]);
    await peerOpens("", ["Core.mmd"], undefined, "00000000000000d1");
    await checkOpenNotes();
    expect((await elsewhere()).files).toEqual([{ path: "Core.mmd", people: [""], you: true }]);
    const bad = parseNote(JSON.stringify({ version: 1, name: `Ca\u0000sey\u202e${"x".repeat(300)}`, at: new Date().toISOString(), files: ["../up.mmd", ".meta/github-token", "notes.txt", 7, "Ok.mmd"] }));
    expect(bad?.files).toEqual(["Ok.mmd"]);
    expect(bad?.name).toMatch(/^Caseyx{95}$/);
    for (const text of [null, "", "[]", "null", "{", '{"version":2}', '{"version":1,"at":"no","files":[]}']) expect(parseNote(text)).toBeNull();
  });

  it("can be turned on from another machine, as a browser does with Docker, and from the command line", async () => {
    await connect({ warnings: false });
    await post("/api/sync/auto-pull", { enabled: true });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      expect((await postLan(lanAddress(), port, "/api/sync/open-warnings", JSON.stringify({ enabled: true }))).status).toBe(200);
      let out = "";
      const io = { stdout: (text: string) => void (out += text), stderr: () => {}, env: { NERDGRAM_URL: `http://127.0.0.1:${port}` } };
      expect(await runCli(["sync", "status"], io as never)).toBe(0);
      expect(out).toContain("Open file warnings: on");
      expect(await runCli(["sync", "open-warnings", "off"], io as never)).toBe(0);
      expect(out).toContain("Open file warnings: off");
      expect(await runCli(["sync", "open-warnings", "maybe"], io as never)).not.toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
