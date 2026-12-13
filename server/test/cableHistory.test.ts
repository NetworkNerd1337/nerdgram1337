import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { diffCableText } from "../src/cableMap/diff.js";
import { blankRun, emptyCableMap, runId } from "../src/cableMap/model.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

describe("cable map history", () => {
  let cleanup = async () => {};
  const api = app();

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("keeps the previous save, diffs schedule rows, and restores through the lock", async () => {
    const path = "Sites/Lab.cablemap.json";
    const first = emptyCableMap("Lab");
    first.runs = [];
    const created = await request(api).put("/api/cablemaps/file").set(json).send({ path, document: first });
    expect(created.status).toBe(200);
    const locked = await request(api).post("/api/lock").set(json).send({ path, sessionId: "tab-history" });
    expect(locked.status).toBe(200);
    const second = emptyCableMap("Lab north");
    const saved = await request(api).put("/api/cablemaps/file").set(json).send({
      path,
      document: second,
      expectedHash: created.body.hash,
      lockToken: locked.body.token,
    });
    expect(saved.status).toBe(200);

    const history = await request(api).get("/api/history").query({ path }).set("Host", HOST);
    expect(history.status).toBe(200);
    expect(history.body.revisions).toHaveLength(1);
    expect(history.body.revisions[0]).toHaveProperty("instanceName");
    const id = history.body.revisions[0].id as string;

    const preview = await request(api).get("/api/history/revision").query({ path, id }).set("Host", HOST);
    expect(preview.status).toBe(200);
    expect(preview.body.content).toContain("Lab");
    expect(preview.body.content).not.toContain("Lab north");

    const diff = await request(api).get("/api/history/diff").query({ path, from: id, to: "current" }).set("Host", HOST);
    expect(diff.status).toBe(200);
    expect(diff.body.note).toBe("Schedule rows");
    expect(diff.body.visualSource).toBeNull();

    const restored = await request(api).post("/api/history/restore").set(json).send({ path, id, lockToken: locked.body.token });
    expect(restored.status).toBe(200);
    const opened = await request(api).get("/api/cablemaps/file").query({ path }).set("Host", HOST);
    expect(opened.body.document.name).toBe("Lab");
    const again = await request(api).get("/api/history").query({ path }).set("Host", HOST);
    expect(again.body.revisions.length).toBeGreaterThanOrEqual(2);
  });

  it("follows history across rename and move, and a duplicate starts empty", async () => {
    const created = await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Lab/Echo.cablemap.json",
      document: emptyCableMap("Echo"),
    });
    expect(created.status).toBe(200);
    const locked = await request(api).post("/api/lock").set(json).send({
      path: "Lab/Echo.cablemap.json",
      sessionId: "tab-move",
    });
    const saved = await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Lab/Echo.cablemap.json",
      document: emptyCableMap("Echo two"),
      expectedHash: created.body.hash,
      lockToken: locked.body.token,
    });
    expect(saved.status).toBe(200);
    await request(api).post("/api/lock/release").set(json).send({
      path: "Lab/Echo.cablemap.json",
      token: locked.body.token,
    });

    const renamed = await request(api).patch("/api/rename").set(json).send({
      from: "Lab/Echo.cablemap.json",
      to: "Lab/Echo west.cablemap.json",
    });
    expect(renamed.status).toBe(200);
    const afterRename = await request(api).get("/api/history").query({ path: "Lab/Echo west.cablemap.json" }).set("Host", HOST);
    expect(afterRename.body.revisions).toHaveLength(1);
    const old = await request(api).get("/api/history").query({ path: "Lab/Echo.cablemap.json" }).set("Host", HOST);
    expect(old.status).toBe(404);
    expect(old.body.code).toBe("not_found");

    const moved = await request(api).post("/api/move").set(json).send({
      from: "Lab/Echo west.cablemap.json",
      toFolder: "Sites",
    });
    expect(moved.status).toBe(200);
    const afterMove = await request(api).get("/api/history").query({ path: "Sites/Echo west.cablemap.json" }).set("Host", HOST);
    expect(afterMove.body.revisions).toHaveLength(1);
    const revision = await request(api)
      .get("/api/history/revision")
      .query({ path: "Sites/Echo west.cablemap.json", id: afterMove.body.revisions[0].id })
      .set("Host", HOST);
    expect(revision.body.content).toContain("Echo");

    const copy = await request(api).post("/api/duplicate").set(json).send({ path: "Sites/Echo west.cablemap.json" });
    expect(copy.status).toBe(201);
    expect(copy.body.path).toBe("Sites/Echo west (copy).cablemap.json");
    const copyHistory = await request(api).get("/api/history").query({ path: copy.body.path }).set("Host", HOST);
    expect(copyHistory.body.revisions).toEqual([]);
    const sourceHistory = await request(api).get("/api/history").query({ path: "Sites/Echo west.cablemap.json" }).set("Host", HOST);
    expect(sourceHistory.body.revisions).toHaveLength(1);
  });

  it("says a duplicate baseline name is on this cable map", async () => {
    const path = "Sites/Lab.cablemap.json";
    const created = await request(api).put("/api/cablemaps/file").set(json).send({
      path,
      document: emptyCableMap("Lab"),
    });
    expect(created.status).toBe(200);
    const first = await request(api).post("/api/history/baseline").set(json).send({ path, name: "Before" });
    expect(first.status).toBe(201);
    const again = await request(api).post("/api/history/baseline").set(json).send({ path, name: "Before" });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('A baseline named "Before" already exists on this cable map.');
  });

  it("counts a rack-only edit, and a notes-only edit, as a changed row", () => {
    const before = emptyCableMap("Lab");
    const run = blankRun(runId(0));
    run.label = "C-1";
    run.source = { ...run.source, rack: "A" };
    before.runs = [run];
    const rack = JSON.parse(JSON.stringify(before)) as typeof before;
    rack.runs[0]!.source.rack = "B";
    const rackDiff = diffCableText(JSON.stringify(before), JSON.stringify(rack));
    expect(rackDiff.summary).toEqual(["0 added", "0 removed", "1 changed"]);
    expect(rackDiff.text.rows[0]?.kind).toBe("change");

    const notes = JSON.parse(JSON.stringify(before)) as typeof before;
    notes.runs[0]!.notes = "labeled";
    const notesDiff = diffCableText(JSON.stringify(before), JSON.stringify(notes));
    expect(notesDiff.summary).toEqual(["0 added", "0 removed", "1 changed"]);
    expect(notesDiff.text.rows[0]?.kind).toBe("change");
  });

  it("reports tags that were added, removed, or cleared", () => {
    const base = emptyCableMap("Lab");
    const withTwo = { ...base, tags: ["shared", "site"] };
    const withThree = { ...base, tags: ["shared", "site", "v-two"] };
    const withOne = { ...base, tags: ["shared"] };
    const withSite = { ...base, tags: ["site"] };

    const added = diffCableText(JSON.stringify(withTwo), JSON.stringify(withThree));
    expect(added.summary).toContain("Changed tags from `shared, site` to `shared, site, v-two`.");
    expect(added.summary).toContain("Added tag `v-two`.");
    expect(added.text.rows.at(-1)).toMatchObject({
      kind: "change",
      left: "tags: shared, site",
      right: "tags: shared, site, v-two",
    });
    expect(added.counts.frontMatter).toBe(1);

    const removed = diffCableText(JSON.stringify(withTwo), JSON.stringify(withOne));
    expect(removed.summary).toContain("Changed tags from `shared, site` to `shared`.");
    expect(removed.summary).toContain("Removed tag `site`.");
    expect(removed.text.rows.at(-1)?.kind).toBe("change");

    const cleared = diffCableText(JSON.stringify(withSite), JSON.stringify(base));
    expect(cleared.summary).toContain("Changed tags from `site` to no tags.");
    expect(cleared.summary).not.toContain("0 added");
    expect(cleared.summary).toContain("Removed tag `site`.");
    expect(cleared.text.rows.at(-1)).toMatchObject({ kind: "remove", left: "tags: site", right: null, leftLine: null, rightLine: null });

    expect(added.summary[0]).toBe("Changed tags from `shared, site` to `shared, site, v-two`.");
    expect(added.text.rows.at(-1)?.leftLine).toBeNull();
    expect(added.text.rows.at(-1)?.rightLine).toBeNull();
  });

  it("reports a name change and a trunk media change without a zero schedule count", () => {
    const before = emptyCableMap("Lab");
    before.trunks = [{ id: "trunk-2", label: "T2", media: "OM4", connector: "LC", strands: 12, sourcePanel: "A", destinationPanel: "B" }];
    const after = JSON.parse(JSON.stringify(before)) as typeof before;
    after.name = "West";
    after.labelPattern = "{label}";
    after.trunks[0]!.media = "OS2";
    const diff = diffCableText(JSON.stringify(before), JSON.stringify(after));
    expect(diff.summary).toEqual([
      "Changed name from `Lab` to `West`.",
      "Changed label pattern from `{building}-{floor}-{room}-{rack}-{panel}-{port}` to `{label}`.",
      "Changed trunk `trunk-2` media from `OM4` to `OS2`.",
    ]);
    expect(diff.text.rows).toEqual([
      expect.objectContaining({ kind: "change", left: "name: Lab", right: "name: West", leftLine: null, rightLine: null }),
      expect.objectContaining({ kind: "change", leftLine: null, rightLine: null }),
      expect.objectContaining({
        kind: "change",
        left: "trunk trunk-2 media: OM4",
        right: "trunk trunk-2 media: OS2",
        leftLine: null,
        rightLine: null,
      }),
    ]);
  });
});
