import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptySite, type SiteDocument } from "../src/sites/model.js";
import { readSiteOverview } from "../src/sites/overview.js";
import { resetSyncForTests } from "../src/sync/engine.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";
import { CLIENT_ID, HOST, blobAt, clearSyncTestEnv, filesAt, installGithub, json, makeApp, mmd, setSyncTestEnv, startGitHttp, waitFor, type LocalGit } from "./syncHelpers.js";

/** Two installs on one repository. Each has its own data folder, and only one runs at a time. */
describe("Git sync of site packages between two installs", () => {
  let remote: LocalGit;
  const app = makeApp();
  const logs = captureConsole();
  const installs: { dir: string; cleanup: () => Promise<void> }[] = [];
  let first = "";
  let second = "";
  let dir = "";

  afterAll(() => logs.restore());

  beforeEach(async () => {
    await resetSyncForTests();
    setSyncTestEnv();
    remote = await startGitHttp();
    for (let index = 0; index < 2; index += 1) installs.push(await makeTempDataDir());
    first = installs[0]!.dir;
    second = installs[1]!.dir;
    await use(first);
  });

  afterEach(async () => {
    await resetSyncForTests();
    await remote.close();
    // Last made, first removed, so each puts back the data folder that was set before it.
    for (const install of installs.splice(0).reverse()) await install.cleanup();
    clearSyncTestEnv();
  });

  async function use(next: string): Promise<void> {
    await resetSyncForTests();
    dir = next;
    process.env.NERDGRAM_DATA_DIR = next;
    // The reset above also forgets the stand-in for GitHub.
    installGithub(remote.url, { empty: false, create: "taken" });
  }

  const post = (url: string, body: object = {}) => request(app).post(url).set(json).send(body);
  const get = (url: string, query: Record<string, string> = {}) => request(app).get(url).query(query).set("Host", HOST);
  const local = (file: string) => fs.readFile(path.join(dir, file), "utf8").catch(() => null);
  const write = async (file: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), text);
  };
  const site = (name: string, paths: string[]): SiteDocument => ({ ...emptySite(name), links: paths.map((item) => ({ path: item })) });
  const save = async (file: string, document: SiteDocument, extra: object = { force: true }) => {
    const saved = await request(app).put("/api/sites/file").set(json).send({ path: file, document, ...extra });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  };
  const push = async () => expect((await post("/api/sync/now")).body.error).toBeNull();
  const pull = async () => (await post("/api/sync/pull")).body;
  const statuses = async (file: string) => (await readSiteOverview(file)).items.map((item) => [item.path, item.status]);

  async function connect(existing: boolean, documents = true) {
    installGithub(remote.url, existing ? { empty: false, create: "taken" } : undefined);
    await post("/api/sync/client-id", { clientId: CLIENT_ID });
    await post("/api/sync/device/start");
    await waitFor(async () => (await get("/api/sync/status")).body.tokenSource === "file");
    const connected = await post("/api/sync/connect", { confirmNonEmpty: existing, documents });
    expect(connected.status, JSON.stringify(connected.body)).toBe(200);
  }

  const PACKAGE = "Packages/Lab.site.json";

  /** Both installs hold two diagrams and a package that links them. This ends on the second one. */
  async function bothHaveIt() {
    await write("Sites/Core.mmd", mmd("core"));
    await write("Sites/Edge.mmd", mmd("edge"));
    await save(PACKAGE, site("Lab", ["Sites/Core.mmd", "Sites/Edge.mmd"]));
    // A second one, because a pull that would remove every tool document asks first.
    await save("Packages/Other.site.json", site("Other", ["Sites/Core.mmd"]));
    await connect(false);
    await use(second);
    await connect(true);
  }

  it("brings a new package whose links work, and later a renamed document with its package", async () => {
    await bothHaveIt();
    expect(await statuses(PACKAGE)).toEqual([["Sites/Core.mmd", "ok"], ["Sites/Edge.mmd", "ok"]]);

    await use(first);
    const renamed = await request(app).patch("/api/rename").set(json).send({ from: "Sites/Core.mmd", to: "Sites/Core 2.mmd", updateLinks: true });
    expect(renamed.status).toBe(200);
    await push();
    await use(second);
    expect((await pull()).error).toBeNull();
    expect(await statuses(PACKAGE)).toEqual([["Sites/Core 2.mmd", "ok"], ["Sites/Edge.mmd", "ok"]]);
    // The package had a version here before the pull, and it is in History.
    expect((await get("/api/history", { path: PACKAGE })).body.revisions).toHaveLength(1);
  });

  it("keeps the package when a linked document is deleted, and the documents when the package is", async () => {
    await bothHaveIt();
    await use(first);
    await request(app).delete("/api/item").set(json).send({ path: "Sites/Edge.mmd", confirmLinks: true });
    await push();
    await use(second);
    expect((await pull()).error).toBeNull();
    expect(await statuses(PACKAGE)).toEqual([["Sites/Core.mmd", "ok"], ["Sites/Edge.mmd", "missing"]]);

    await use(first);
    await request(app).delete("/api/item").set(json).send({ path: PACKAGE });
    await push();
    await use(second);
    expect((await pull()).error).toBeNull();
    expect(await local(PACKAGE)).toBeNull();
    expect(await local("Sites/Core.mmd")).toBe(mmd("core"));
    const trash = (await get("/api/trash")).body.items.map((item: { originalPath: string }) => item.originalPath);
    expect(trash).toContain(PACKAGE);
  });

  it("asks about a package changed on both, and Keep both makes a second working one", async () => {
    await bothHaveIt();
    await use(first);
    await save(PACKAGE, site("Lab, edited first", ["Sites/Core.mmd"]));
    await push();
    await use(second);
    await save(PACKAGE, site("Lab, edited second", ["Sites/Edge.mmd"]));
    const pulled = await pull();
    expect(pulled.conflicts.map((item: { path: string }) => item.path)).toEqual([PACKAGE]);
    expect(await local(PACKAGE)).toContain("edited second");
    const done = await post("/api/sync/resolve", { choices: [{ path: PACKAGE, choice: "both" }] });
    expect(done.body.error).toBeNull();
    expect(await statuses(PACKAGE)).toEqual([["Sites/Edge.mmd", "ok"]]);
    expect(await statuses("Packages/Lab (from GitHub).site.json")).toEqual([["Sites/Core.mmd", "ok"]]);
  });

  it("keeps packages on this computer while tool documents are off", async () => {
    await write("Core.mmd", mmd("core"));
    await save(PACKAGE, site("Lab", ["Core.mmd"]));
    await connect(false, false);
    expect((await get("/api/sync/status")).body.documentsLeftOut).toBe(1);
    await save(PACKAGE, site("Lab, edited", ["Core.mmd"]));
    await push();
    expect((await filesAt(remote.bare)).filter((name) => name.endsWith(".json"))).toEqual([]);
    expect(await blobAt(remote.bare, "Core.mmd")).toBe(mmd("core"));
  });
});
