import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyRackElevation } from "../src/racks/model.js";
import { emptyRowChoice, emptySite, type SiteDocument, type SiteLink } from "../src/sites/model.js";
import { makeTempDataDir } from "./helpers.js";
import { otherSite, sharedInventory, sharedPlan } from "./siteTestData.js";

const json = { "Content-Type": "application/json" };
const DIAGRAM = "flowchart LR\n  A[Core] --> B[Edge]\n";

describe("site packages in the library", () => {
  let dir = "";
  let cleanup = async () => {};
  let api: ReturnType<typeof createApp>;

  beforeEach(async () => {
    ({ dir, cleanup } = await makeTempDataDir());
    api = createApp();
  });
  afterEach(() => cleanup());

  const text = (file: string) => fs.readFile(path.join(dir, file), "utf8");
  const write = async (file: string, content: unknown) => {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content));
  };
  const site = (name: string, links: (string | SiteLink)[]): SiteDocument => ({ ...emptySite(name), links: links.map((link) => (typeof link === "string" ? { path: link } : link)) });
  const get = (url: string, query: Record<string, string> = {}) => request(api).get(url).query(query);
  const put = (file: string, document: unknown, extra: object = {}) => request(api).put("/api/sites/file").set(json).send({ path: file, document, ...extra });
  const rename = (from: string, to: string, extra: object = {}) => request(api).patch("/api/rename").set(json).send({ from, to, ...extra });
  const linksOf = async (file: string) => (await get("/api/sites/file", { path: file })).body.document.links.map((link: SiteLink) => link.path);
  const overview = async (document: SiteDocument, file = "Lab.site.json") => (await request(api).post("/api/sites/overview").set(json).send({ path: file, document })).body;

  async function seed() {
    await write("Sites/Core.mmd", DIAGRAM);
    await write("Sites/Edge.mmd", DIAGRAM);
    await write("Sites/Hall.racks.json", emptyRackElevation("Hall"));
    await write("Carriers.circuits.json", sharedInventory());
    await write("Plan.ipplan.json", sharedPlan());
    expect((await put("Packages/Lab A.site.json", site("Lab A", ["Sites/Core.mmd", "Sites/Hall.racks.json", "Carriers.circuits.json"]))).status).toBe(200);
    expect((await put("Packages/Lab B.site.json", site("Lab B", ["Sites/Core.mmd"]))).status).toBe(200);
  }

  it("keeps packages apart that share a document", async () => {
    await seed();
    const listed = (await get("/api/sites")).body.sites;
    expect(listed.map((item: { path: string; documents: number }) => [item.path, item.documents])).toEqual([
      ["Packages/Lab A.site.json", 3],
      ["Packages/Lab B.site.json", 1],
    ]);
    expect((await get("/api/sites/uses", { path: "Sites/Core.mmd" })).body.sites).toEqual([
      { path: "Packages/Lab A.site.json", name: "Lab A" },
      { path: "Packages/Lab B.site.json", name: "Lab B" },
    ]);
    const read = await get("/api/sites/file", { path: "Packages/Lab A.site.json" });
    const before = await text("Sites/Core.mmd");
    await put("Packages/Lab A.site.json", { ...read.body.document, links: read.body.document.links.slice(1) }, { expectedHash: read.body.hash });
    expect(await linksOf("Packages/Lab A.site.json")).toEqual(["Sites/Hall.racks.json", "Carriers.circuits.json"]);
    expect(await linksOf("Packages/Lab B.site.json")).toEqual(["Sites/Core.mmd"]);
    expect(await text("Sites/Core.mmd")).toBe(before);
    // The earlier links are in the history, and can be brought back.
    const history = await get("/api/history", { path: "Packages/Lab A.site.json" });
    expect(history.body.revisions).toHaveLength(1);
  });

  it("adds documents to a saved package, says which it had, and refuses one that is open", async () => {
    await seed();
    const add = (documents: unknown, file = "Packages/Lab B.site.json") => request(api).post("/api/sites/add").set(json).send({ path: file, documents });
    const added = await add(["Sites/Core.mmd", "Sites/Edge.mmd", "Plan.ipplan.json"]);
    expect(added.body).toMatchObject({ added: ["Sites/Edge.mmd", "Plan.ipplan.json"], already: ["Sites/Core.mmd"] });
    expect(await linksOf("Packages/Lab B.site.json")).toEqual(["Sites/Core.mmd", "Sites/Edge.mmd", "Plan.ipplan.json"]);
    for (const bad of [[], "Sites/Core.mmd", ["../Other.mmd"], [".meta/tokens.json"], ["Packages/Lab A.site.json"]]) expect((await add(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await add(["Sites/Core.mmd"], "Gone.site.json")).status).toBe(404);
    await request(api).post("/api/lock").set(json).send({ path: "Packages/Lab B.site.json", sessionId: "someone" });
    const locked = await add(["Carriers.circuits.json"]);
    expect([locked.status, locked.body.code]).toEqual([423, "locked"]);
  });

  it("asks before a rename of a linked document or its folder, then updates the packages", async () => {
    await seed();
    const asks = await rename("Sites/Core.mmd", "Sites/Core 2.mmd");
    expect([asks.status, asks.body.code]).toEqual([409, "links"]);
    expect(asks.body.files).toEqual(["Packages/Lab A.site.json", "Packages/Lab B.site.json"]);
    const renamed = await rename("Sites/Core.mmd", "Sites/Core 2.mmd", { updateLinks: true });
    expect(renamed.body.updated).toEqual(expect.arrayContaining(["Packages/Lab A.site.json", "Packages/Lab B.site.json"]));
    expect(await linksOf("Packages/Lab B.site.json")).toEqual(["Sites/Core 2.mmd"]);
    expect((await rename("Sites", "Campus", { updateLinks: true })).status).toBe(200);
    expect(await linksOf("Packages/Lab A.site.json")).toEqual(["Campus/Core 2.mmd", "Campus/Hall.racks.json", "Carriers.circuits.json"]);
    // A folder that holds a package and its documents moves both.
    await rename("Packages/Lab B.site.json", "Campus/Lab B.site.json");
    expect((await rename("Campus", "Archive/Campus", { updateLinks: true })).status).toBe(200);
    expect(await linksOf("Archive/Campus/Lab B.site.json")).toEqual(["Archive/Campus/Core 2.mmd"]);
  });

  it("skips and names a package that someone is editing", async () => {
    await seed();
    await request(api).post("/api/lock").set(json).send({ path: "Packages/Lab A.site.json", sessionId: "someone" });
    const renamed = await rename("Sites/Core.mmd", "Sites/New.mmd", { updateLinks: true });
    expect(renamed.status).toBe(200);
    expect(renamed.body.skippedLocked).toEqual(["Packages/Lab A.site.json"]);
    expect(await linksOf("Packages/Lab A.site.json")).toContain("Sites/Core.mmd");
    expect(await linksOf("Packages/Lab B.site.json")).toEqual(["Sites/New.mmd"]);
  });

  it("asks before a linked document goes to the trash, shows it as missing, and a restore repairs the link", async () => {
    await seed();
    const trash = (file: string, extra: object = {}) => request(api).delete("/api/item").set(json).send({ path: file, ...extra });
    for (const target of ["Sites/Core.mmd", "Sites"]) {
      const asks = await trash(target);
      expect([asks.status, asks.body.code]).toEqual([409, "linked"]);
      expect(asks.body.files).toEqual(expect.arrayContaining(["Packages/Lab A.site.json", "Packages/Lab B.site.json"]));
    }
    expect((await trash("Sites/Core.mmd", { confirmLinks: true })).status).toBe(204);
    const document = (await get("/api/sites/file", { path: "Packages/Lab B.site.json" })).body.document;
    expect((await overview(document)).items).toEqual([expect.objectContaining({ path: "Sites/Core.mmd", status: "missing" })]);
    const item = (await get("/api/trash")).body.items[0];
    expect((await request(api).post("/api/trash/restore").set(json).send({ id: item.id })).status).toBe(200);
    expect((await overview(document)).items).toEqual([expect.objectContaining({ path: "Sites/Core.mmd", status: "ok" })]);
  });

  it("deletes, restores, and duplicates a package without touching its documents", async () => {
    await seed();
    const files = ["Sites/Core.mmd", "Sites/Hall.racks.json", "Carriers.circuits.json"];
    const before = await Promise.all(files.map(text));
    const copy = await request(api).post("/api/duplicate").set(json).send({ path: "Packages/Lab A.site.json" });
    expect(copy.status).toBeLessThan(300);
    expect(await linksOf("Packages/Lab A (copy).site.json")).toEqual(files);
    expect((await request(api).delete("/api/item").set(json).send({ path: "Packages/Lab A.site.json" })).status).toBe(204);
    const item = (await get("/api/trash")).body.items[0];
    expect(item).toMatchObject({ originalPath: "Packages/Lab A.site.json" });
    expect((await request(api).post("/api/trash/restore").set(json).send({ id: item.id })).status).toBe(200);
    expect(await linksOf("Packages/Lab A.site.json")).toEqual(files);
    expect(await Promise.all(files.map(text))).toEqual(before);
  });

  it("shows the saved version of each document, and only the rows of the site", async () => {
    await seed();
    const rows = { ...emptyRowChoice(["Lab A"]) };
    const document = site("Lab A", ["Sites/Hall.racks.json", { path: "Carriers.circuits.json", rows }, { path: "Plan.ipplan.json", rows }]);
    const first = await overview(document);
    expect(first.circuits.rows.map((row: { circuitId: string }) => row.circuitId)).toEqual(["CKT-A1", "CKT-A2"]);
    expect(first.subnets.total).toBe(2);
    expect(first.vlans.rows.map((row: { vlanId: string }) => row.vlanId)).toEqual(["10"]);
    expect(first.items[1].rows).toMatchObject({ chosen: 2, total: 3, noun: "circuits" });
    expect(JSON.stringify([first.circuits, first.subnets, first.vlans])).not.toMatch(otherSite);
    const shared = sharedInventory();
    shared.circuits[0]!.bandwidth = "10 Gbps";
    await write("Carriers.circuits.json", shared);
    expect((await overview(document)).circuits.rows[0].bandwidth).toBe("10 Gbps");
    // A whole document that holds other sites says how many rows match.
    const whole = site("Lab A", ["Carriers.circuits.json"]);
    whole.fields.siteName = "Lab A";
    expect((await overview(whole)).items[0].hint).toMatchObject({ matched: 2, total: 3 });
    // Nothing matches: nothing is shown, not the whole document.
    const none = await overview(site("Lab C", [{ path: "Carriers.circuits.json", rows: emptyRowChoice(["Lab C"]) }]));
    expect([none.circuits.total, none.items[0].rows.chosen]).toEqual([0, 0]);
  });

  it("never reads a file outside the library, under .meta, or of another type", async () => {
    await seed();
    await write(".meta/Secret.mmd", DIAGRAM);
    await write("Notes.txt", "private");
    await write("Data.csv", "a,b\n1,2\n");
    const outside = path.join(path.dirname(dir), `${path.basename(dir)}-outside.mmd`);
    await fs.writeFile(outside, DIAGRAM);
    await fs.symlink(outside, path.join(dir, "Sites", "Linked.mmd"));
    await fs.symlink(path.join(dir, ".meta"), path.join(dir, "Sites", "meta"));
    try {
      const unsafe = [outside, `../${path.basename(outside)}`, "Sites/../.meta/Secret.mmd", ".meta/Secret.mmd", ".meta/tokens.json", "Notes.txt", "Data.csv", "C:/x.mmd", ""];
      for (const file of unsafe) {
        const answer = await get("/api/sites/original", { path: file });
        expect([file, answer.status]).toEqual([file, 400]);
        expect(JSON.stringify(answer.body)).not.toContain(dir);
      }
      for (const file of ["Sites/Linked.mmd", "Sites/meta/Secret.mmd", "Sites/Gone.mmd"]) expect([file, (await get("/api/sites/original", { path: file })).status]).toEqual([file, 404]);
      // A package edited by hand drops those links, and a link to a symbolic link is missing.
      await write("Hand.site.json", { ...emptySite("Hand"), links: [...unsafe, "Sites/Linked.mmd", "Sites/meta/Secret.mmd"].map((file) => ({ path: file })) });
      const read = (await get("/api/sites/file", { path: "Hand.site.json" })).body.document;
      expect(read.links).toEqual([{ path: "Sites/Linked.mmd" }, { path: "Sites/meta/Secret.mmd" }]);
      expect((await overview(read)).items.map((item: { status: string }) => item.status)).toEqual(["missing", "missing"]);
      // A data file is read only through the diagram that was made from it.
      expect((await get("/api/sites/data-file", { diagram: "Sites/Core.mmd", path: "Data.csv" })).status).toBe(404);
    } finally {
      await fs.rm(outside, { force: true });
    }
  });

  it("is found by its details, its linked names, and its tags", async () => {
    await seed();
    const document = { ...site("Lab A", ["Sites/Core.mmd"]), tags: ["lab"] };
    document.fields.address = "100 Example Way";
    await put("Lab.site.json", document);
    const found = await get("/api/find", { q: "100 Example Way" });
    expect(found.body.documents.map((item: { path: string }) => item.path)).toEqual(["Lab.site.json"]);
    expect((await get("/api/tags")).body.tags).toEqual([expect.objectContaining({ tag: "lab", sites: 1 })]);
    expect((await get("/api/sites")).body.sites[0].details).toEqual(expect.arrayContaining(["100 Example Way"]));
    expect((await put("Bad.site.json", { kind: "nerdgram.racks", version: 1 })).status).toBe(400);
    expect((await put("Bad.racks.json", document)).status).toBe(400);
  });
});
