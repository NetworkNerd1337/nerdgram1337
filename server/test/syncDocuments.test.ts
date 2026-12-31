import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { createServer } from "node:http";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptyCableMap } from "../src/cableMap/model.js";
import { writeCableMap } from "../src/cableMap/store.js";
import { emptyCircuitInventory } from "../src/circuits/model.js";
import { writeCircuitInventory } from "../src/circuits/store.js";
import { emptyIpPlan } from "../src/ipplans/model.js";
import { writeIpPlan } from "../src/ipplans/store.js";
import { emptyRackElevation } from "../src/racks/model.js";
import { writeRackElevation } from "../src/racks/store.js";
import { emptyRunbook } from "../src/runbooks/model.js";
import { writeRunbook } from "../src/runbooks/store.js";
import { emptySite } from "../src/sites/model.js";
import { writeSite } from "../src/sites/store.js";
import { main } from "../src/cli.js";
import { TOOL_KIND_INFO, type ToolKind } from "../src/toolKinds.js";
import { previewPair, resetSyncForTests, setDocuments } from "../src/sync/engine.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import {
  CLIENT_ID,
  HOST,
  blobAt,
  clearSyncTestEnv,
  commitManyOnRemote,
  filesAt,
  installGithub,
  json,
  makeApp,
  mmd,
  seedBare,
  setSyncTestEnv,
  startGitHttp,
  waitFor,
  type LocalGit,
} from "./syncHelpers.js";

/** Tool documents: every kind, the choice to include them, and an older release on the same repository. */
describe("GitHub sync tool documents", () => {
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

  async function connect(options: { existing?: boolean; documents?: boolean } = {}) {
    installGithub(remote.url, options.existing ? { empty: false, create: "taken" } : undefined);
    await post("/api/sync/client-id", { clientId: CLIENT_ID });
    await post("/api/sync/device/start");
    await waitFor(async () => (await request(app).get("/api/sync/status").set("Host", HOST)).body.tokenSource === "file");
    const connected = await post("/api/sync/connect", { confirmNonEmpty: options.existing === true, documents: options.documents });
    expect(connected.status).toBe(200);
    return connected.body;
  }

  const paths = () => request(app).get("/api/sync/status").set("Host", HOST).then((res) => res.body.conflicts.map((item: { path: string }) => item.path));

  /** A saved document of each kind, made by the app itself, so its bytes are what the editor writes. */
  const KINDS: Record<ToolKind, string> = { cablemaps: "Hall", circuits: "WAN", runbooks: "Change", racks: "Room", ipplans: "Plan", sites: "Campus" };
  const file = (kind: ToolKind) => `Site/${KINDS[kind]}${TOOL_KIND_INFO[kind].ext}`;
  const text: Partial<Record<ToolKind, string>> = {};
  async function makeAll(): Promise<void> {
    const make: Record<ToolKind, (at: string, name: string) => Promise<unknown>> = {
      cablemaps: (at, name) => writeCableMap(at, emptyCableMap(name)),
      circuits: (at, name) => writeCircuitInventory(at, emptyCircuitInventory(name)),
      runbooks: (at, name) => writeRunbook(at, emptyRunbook(name)),
      racks: (at, name) => writeRackElevation(at, emptyRackElevation(name)),
      ipplans: (at, name) => writeIpPlan(at, emptyIpPlan(name)),
      sites: (at, name) => writeSite(at, emptySite(name)),
    };
    for (const kind of Object.keys(KINDS) as ToolKind[]) {
      await make[kind](file(kind), KINDS[kind]);
      text[kind] = (await local(file(kind))) ?? "";
    }
  }
  const renamed = (kind: ToolKind, title: string) => (text[kind] ?? "").replace(`"name":"${KINDS[kind]}"`, `"name":"${title}"`);
  const kinds = Object.keys(KINDS) as ToolKind[];

  it("sends every kind, brings changes back with history, and deletes to Trash", async () => {
    await makeAll();
    const body = await connect();
    expect([body.documents, body.documentsLeftOut]).toEqual([true, 0]);
    for (const kind of kinds) expect(await blobAt(remote.bare, file(kind))).toBe(text[kind]);

    await commitManyOnRemote(remote.url, Object.fromEntries(kinds.map((kind) => [file(kind), renamed(kind, "Edited")])));
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    for (const kind of kinds) {
      expect(renamed(kind, "Edited")).not.toBe(text[kind]);
      expect(await local(file(kind))).toBe(renamed(kind, "Edited"));
      const history = await request(app).get("/api/history").query({ path: file(kind) }).set("Host", HOST);
      expect([kind, history.body.revisions.length]).toEqual([kind, 1]);
    }

    await commitManyOnRemote(remote.url, { [file("racks")]: null });
    expect((await post("/api/sync/pull")).body.error).toBeNull();
    expect(await local(file("racks"))).toBeNull();
    const trash = await request(app).get("/api/trash").set("Host", HOST);
    expect(trash.body.items.map((item: { originalPath: string }) => item.originalPath)).toEqual([file("racks")]);
  });

  it("does not upload documents from an install that has not been asked", async () => {
    await makeAll();
    await write("A.mmd", mmd("one"));
    await connect();
    // What a release before this one leaves behind: the setting is missing.
    const config = path.join(dir, ".meta", "github-sync.json");
    const saved = JSON.parse(await fs.readFile(config, "utf8"));
    delete saved.documents;
    await fs.writeFile(config, JSON.stringify(saved));
    await write(file("racks"), renamed("racks", "Local"));
    await write("A.mmd", mmd("two"));
    const now = await post("/api/sync/now");
    expect([now.body.documents, now.body.documentsLeftOut, now.body.pending]).toEqual([null, 6, false]);
    expect(await blobAt(remote.bare, "A.mmd")).toBe(mmd("two"));
    // Copies already on GitHub are neither changed nor deleted.
    for (const kind of kinds) expect(await blobAt(remote.bare, file(kind))).toBe(text[kind]);
  });

  it("compares with GitHub before it turns documents on", async () => {
    await makeAll();
    await connect({ documents: false });
    expect((await filesAt(remote.bare)).some((name) => name.startsWith("Site/"))).toBe(false);
    await commitManyOnRemote(remote.url, { [file("racks")]: renamed("racks", "Git"), "Other.ipplan.json": text.ipplans ?? "" });
    const on = await post("/api/sync/documents", { include: true });
    expect(on.status).toBe(200);
    expect(await paths()).toEqual([file("racks")]);
    expect(await local(file("racks"))).toBe(text.racks);
    const done = await post("/api/sync/resolve", { choices: [{ path: file("racks"), choice: "both" }] });
    expect(done.body.error).toBeNull();
    expect(await local("Other.ipplan.json")).toBe(text.ipplans);
    expect(await local("Site/Room (from GitHub).racks.json")).toBe(renamed("racks", "Git"));
    for (const kind of kinds) expect(await blobAt(remote.bare, file(kind))).toBe(text[kind]);

    await post("/api/sync/documents", { include: false });
    await write(file("circuits"), renamed("circuits", "Later"));
    await post("/api/sync/now");
    expect(await blobAt(remote.bare, file("circuits"))).toBe(text.circuits);
  });

  it("never sends a document that was turned off before the commit was pushed", async () => {
    await makeAll();
    await write("A.mmd", mmd("one"));
    await connect({ documents: false });
    await commitManyOnRemote(remote.url, { [file("racks")]: renamed("racks", "Git") });
    // The conflict leaves a local commit with every document in it, waiting to be pushed.
    await post("/api/sync/documents", { include: true });
    expect(await paths()).toEqual([file("racks")]);
    const off = await post("/api/sync/documents", { include: false });
    expect([off.body.error, off.body.conflicts]).toEqual([null, []]);
    await write("A.mmd", mmd("two"));
    await post("/api/sync/now");
    expect(await blobAt(remote.bare, "A.mmd")).toBe(mmd("two"));
    expect((await filesAt(remote.bare)).filter((name) => name.startsWith("Site/"))).toEqual([file("racks")]);
  });

  it("moves the only document to Trash when it is deleted on GitHub, without asking", async () => {
    await write(file("cablemaps"), text.cablemaps);
    await connect();
    await commitManyOnRemote(remote.url, { [file("cablemaps")]: null });
    const pulled = await post("/api/sync/pull");
    expect([pulled.status, pulled.body.error, pulled.body.conflicts]).toEqual([200, null, []]);
    expect(await local(file("cablemaps"))).toBeNull();
    const trash = await request(app).get("/api/trash").set("Host", HOST);
    expect(JSON.stringify(trash.body)).toContain(file("cablemaps"));
  });

  it("asks when the only document was also changed on this computer", async () => {
    await write(file("cablemaps"), text.cablemaps);
    await connect();
    await commitManyOnRemote(remote.url, { [file("cablemaps")]: null });
    const mine = renamed("cablemaps", "Mine");
    await write(file("cablemaps"), mine);
    const pulled = await post("/api/sync/pull");
    expect(pulled.body.conflicts.map((item: { reason: string }) => item.reason)).toEqual(["remote_deleted"]);
    expect(await local(file("cablemaps"))).toBe(mine);
  });

  it("asks when every document left GitHub at once, as an older release does", async () => {
    await makeAll();
    await connect();
    await commitManyOnRemote(remote.url, Object.fromEntries(kinds.map((kind) => [file(kind), null])));
    const pulled = await post("/api/sync/pull");
    expect(pulled.body.conflicts).toHaveLength(6);
    expect(new Set(pulled.body.conflicts.map((item: { reason: string }) => item.reason))).toEqual(new Set(["documents_missing"]));
    for (const kind of kinds) expect(await local(file(kind))).toBe(text[kind]);
    await post("/api/sync/resolve", { choices: kinds.map((kind) => ({ path: file(kind), choice: "local" })) });
    for (const kind of kinds) expect(await blobAt(remote.bare, file(kind))).toBe(text[kind]);
  });

  it("asks before a damaged GitHub copy replaces a good one, and before an open one is replaced", async () => {
    await makeAll();
    await connect();
    const lock = await post("/api/lock", { path: file("runbooks"), sessionId: "editor-1" });
    expect(lock.status).toBe(200);
    await commitManyOnRemote(remote.url, { [file("racks")]: "<<<<<<< HEAD\n{", [file("runbooks")]: renamed("runbooks", "Git") });
    const pulled = await post("/api/sync/pull");
    expect(pulled.body.conflicts.map((item: { path: string; reason: string }) => [item.path, item.reason])).toEqual([
      [file("runbooks"), "locked"],
      [file("racks"), "damaged"],
    ]);
    expect((await post("/api/sync/resolve", { choices: [{ path: file("runbooks"), choice: "remote" }] })).status).toBe(423);
  });

  it("lets only the NerdGram machine add documents to a public repository", async () => {
    await makeAll();
    await connect({ documents: false });
    const config = path.join(dir, ".meta", "github-sync.json");
    await fs.writeFile(config, JSON.stringify({ ...JSON.parse(await fs.readFile(config, "utf8")), private: false }));
    await expect(setDocuments(true, false)).rejects.toMatchObject({ status: 403, code: "local_only" });
    expect((await post("/api/sync/documents", { include: "yes" })).status).toBe(400);
  });

  it("starts a preview just above the first difference and breaks JSON into lines", () => {
    const doc = (last: string) => JSON.stringify({ rows: Array.from({ length: 200 }, (_, index) => `row ${index}`), last });
    const [left, right] = previewPair("Room.racks.json", doc("here"), doc("there"));
    expect(left?.startsWith("…\n")).toBe(true);
    expect(left).toContain('"last": "here"');
    expect(right).toContain('"last": "there"');
    expect(previewPair("A.mmd", "one", null)).toEqual(["one", null]);
    expect(previewPair("A.racks.json", "<<<<", "{}")).toEqual(["<<<<", "{}"]);
  });

  it("syncs, pulls, resolves, and switches documents from the command line", async () => {
    await makeAll();
    await write("A.mmd", mmd("one"));
    await connect({ documents: false });
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as { port: number };
    let out = "";
    const run = async (...args: string[]) => {
      out = "";
      const add = (chunk: string) => void (out += chunk);
      return main(["sync", ...args, "--url", `http://127.0.0.1:${port}`], { stdout: add, stderr: add });
    };
    try {
      expect(await run("status")).toBe(0);
      expect(out).toContain("6 tool documents are not copied");
      expect(await run("documents", "on")).toBe(0);
      expect(out).toContain("Copies: diagrams and tool documents");
      expect(await blobAt(remote.bare, file("racks"))).toBe(text.racks);
      await write("A.mmd", mmd("two"));
      expect(await run("now")).toBe(0);
      expect(await blobAt(remote.bare, "A.mmd")).toBe(mmd("two"));
      await commitManyOnRemote(remote.url, { "A.mmd": mmd("git") });
      await write("A.mmd", mmd("mine"));
      expect(await run("now")).toBe(1);
      expect(out).toContain("Pull to bring them in");
      expect(await run("pull")).toBe(1);
      expect(out).toContain("Conflict: A.mmd (changed in both places)");
      expect(await run("resolve")).toBe(1);
      expect(await run("resolve", "B.mmd", "--keep", "local")).toBe(1);
      expect(await run("resolve", "--keep", "remote")).toBe(0);
      expect(await local("A.mmd")).toBe(mmd("git"));
      expect(await run("resolve", "--keep", "remote")).toBe(1);
      expect(await run("documents", "maybe")).toBe(1);
      expect(out).not.toContain("TESTTOKEN");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
