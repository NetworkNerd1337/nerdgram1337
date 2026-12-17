import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { diffCableText } from "../src/cableMap/diff.js";
import {
  addClosure,
  addFiberCable,
  addSplice,
  bulkStrandEdit,
  cablesAtClosure,
  contrastRatio,
  deleteClosure,
  deleteFiberCable,
  deleteSplices,
  fiberDiffLines,
  setClosureCables,
  setStrandField,
  spliceDiagramSvg,
  spliceReportRows,
  spliceStraightThrough,
  strandColorText,
  strandPosition,
  strandReportRows,
  strandRows,
  strandsSvg,
  tiaColor,
  traceLines,
  traceStrand,
  updateClosureField,
  updateSpliceField,
  updateTrunkField,
  validateFiber,
} from "../src/cableMap/fiber.js";
import { addFiberTrunk, templateSingleIdf } from "../src/cableMap/grid.js";
import { emptyCableMap, normalizeDocument, type CableMapDocument } from "../src/cableMap/model.js";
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

/** Two 24-strand cables meeting in one splice closure, A at the MDF and Z at a pedestal. */
function plant(): { doc: CableMapDocument; feeder: string; drop: string; closure: string } {
  let doc = emptyCableMap("Fiber plant");
  const feederAdd = addFiberCable(doc, {
    label: "FDR-1",
    strands: 24,
    media: "OS2",
    cableType: "loose tube",
    aEnd: "MDF-FP1",
    zEnd: "SC-101",
  });
  doc = feederAdd.doc;
  const dropAdd = addFiberCable(doc, { label: "DRP-7", strands: 24, media: "OS2", aEnd: "SC-101", zEnd: "PED-7" });
  doc = dropAdd.doc;
  const closureAdd = addClosure(doc, { label: "SC-101", kind: "splice closure", location: "Pole 14" });
  doc = closureAdd.doc;
  return { doc, feeder: feederAdd.id, drop: dropAdd.id, closure: closureAdd.id };
}

describe("fiber colors", () => {
  it("names the twelve TIA-598 colors and adds a tracer past twelve", () => {
    expect([1, 2, 3, 6, 8, 12].map((position) => tiaColor(position).name)).toEqual([
      "Blue",
      "Orange",
      "Green",
      "White",
      "Black",
      "Aqua",
    ]);
    expect(tiaColor(13)).toMatchObject({ name: "Blue with black tracer", tracer: "#212121" });
    expect(tiaColor(20)).toMatchObject({ name: "Black with yellow tracer", tracer: "#fdd835" });
    expect(tiaColor(25).name).toBe("Blue with black tracer, set 3");
  });

  it("draws every strand number with at least 4.5:1 against its fiber color", () => {
    for (let position = 1; position <= 12; position += 1) {
      const color = tiaColor(position);
      expect(contrastRatio(color.hex, color.text)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("places a strand in its tube from the strands per tube", () => {
    const { doc, feeder } = plant();
    const trunk = doc.trunks.find((item) => item.id === feeder)!;
    expect(strandPosition(trunk, 1)).toMatchObject({ tube: 1, inTube: 1 });
    expect(strandPosition(trunk, 14)).toMatchObject({ tube: 2, inTube: 2 });
    expect(strandColorText(trunk, 14)).toBe("Orange / Orange");
    const six = updateTrunkField(doc, feeder, "strandsPerTube", "6");
    expect(strandColorText(six.trunks.find((item) => item.id === feeder)!, 14)).toBe("Green / Orange");
  });
});

describe("fiber model", () => {
  it("leaves a map without fiber data exactly as it was", () => {
    const doc = templateSingleIdf();
    const normalized = normalizeDocument(JSON.parse(JSON.stringify(doc)))!;
    expect(JSON.stringify(normalized)).toBe(JSON.stringify(normalizeDocument(doc)));
    expect(normalized).not.toHaveProperty("strands");
    expect(normalized).not.toHaveProperty("closures");
    expect(normalized).not.toHaveProperty("splices");
    const trunked = addFiberTrunk(emptyCableMap("T"), {
      label: "T1",
      strands: 12,
      media: "OM4",
      connector: "LC",
      source: { panel: "A" },
      destination: { panel: "B" },
    });
    expect(Object.keys(normalizeDocument(trunked)!.trunks[0]!).sort()).toEqual(
      ["connector", "destinationPanel", "id", "label", "media", "sourcePanel", "strands"].sort(),
    );
  });

  it("round-trips strands, splice points, and splices and drops records it cannot use", () => {
    const { doc, feeder, drop, closure } = plant();
    let next = setStrandField(doc, feeder, 3, "status", "lit");
    next = setStrandField(next, feeder, 3, "circuit", "CKT-1001");
    next = addSplice(next, closure).doc;
    const raw = JSON.parse(JSON.stringify(next));
    raw.strands.push({ trunkId: feeder, strand: 999, status: "lit" }, { trunkId: "", strand: 1, status: "lit" }, { trunkId: feeder, strand: 4 });
    raw.splices.push({ id: "bad" });
    const read = normalizeDocument(raw)!;
    expect(read.strands).toEqual([expect.objectContaining({ trunkId: feeder, strand: 3, status: "lit", circuit: "CKT-1001" })]);
    expect(read.closures?.[0]).toMatchObject({ id: closure, label: "SC-101", location: "Pole 14" });
    expect(read.splices).toHaveLength(1);
    expect(read.splices?.[0]).toMatchObject({ fromTrunk: feeder, fromStrand: 1, toTrunk: drop, toStrand: 1 });
    expect(read.trunks[0]).toMatchObject({ cableType: "loose tube" });
  });

  it("removes a strand record when every field is cleared", () => {
    const { doc, feeder } = plant();
    const lit = setStrandField(doc, feeder, 5, "status", "lit");
    expect(lit.strands).toHaveLength(1);
    const cleared = setStrandField(lit, feeder, 5, "status", "");
    expect(cleared).not.toHaveProperty("strands");
    expect(setStrandField(doc, feeder, 99, "status", "lit")).toBe(doc);
  });

  it("bulk edits strands and keeps fields left blank", () => {
    const { doc, feeder } = plant();
    const withNote = setStrandField(doc, feeder, 2, "notes", "keep me");
    const edited = bulkStrandEdit(withNote, feeder, [1, 2, 3], { status: "reserved", circuit: "" });
    expect(strandRows(edited, feeder).slice(0, 3).map((row) => row.record.status)).toEqual(["reserved", "reserved", "reserved"]);
    expect(strandRows(edited, feeder)[1]!.record.notes).toBe("keep me");
  });

  it("adds a fiber cable with or without schedule rows and gives each a unique id", () => {
    const base = emptyCableMap("Plant");
    const plain = addFiberCable(base, { label: "OSP-1", strands: 48, media: "OS2", strandsPerTube: 12 });
    expect(plain.doc.runs).toHaveLength(0);
    expect(plain.doc.trunks[0]).not.toHaveProperty("strandsPerTube");
    const patched = addFiberCable(plain.doc, { label: "IFC-1", strands: 12, media: "OM4", aEnd: "FP1", zEnd: "FP2", scheduleRows: true });
    expect(patched.doc.runs).toHaveLength(12);
    expect(patched.doc.runs[11]).toMatchObject({ trunkId: patched.id, strand: "12", label: "IFC-1-12" });
    expect(patched.doc.runs[0]!.source.panel).toBe("FP1");
    const removed = deleteFiberCable(patched.doc, plain.id);
    const again = addFiberCable(removed, { label: "OSP-2", strands: 12, media: "OS2" });
    expect(new Set(again.doc.trunks.map((trunk) => trunk.id)).size).toBe(again.doc.trunks.length);
    const viaGrid = addFiberTrunk(removed, { label: "T", strands: 2, media: "OM4", connector: "LC", source: {}, destination: {} });
    expect(new Set(viaGrid.trunks.map((trunk) => trunk.id)).size).toBe(viaGrid.trunks.length);
  });

  it("edits a cable and drops strand records past a shorter count", () => {
    const { doc, feeder } = plant();
    const withRecords = setStrandField(setStrandField(doc, feeder, 20, "status", "lit"), feeder, 2, "status", "lit");
    const shorter = updateTrunkField(withRecords, feeder, "strands", "12");
    expect(shorter.trunks.find((trunk) => trunk.id === feeder)!.strands).toBe(12);
    expect(shorter.strands?.map((item) => item.strand)).toEqual([2]);
    expect(updateTrunkField(doc, feeder, "strands", "0")).toBe(doc);
    const noted = updateTrunkField(doc, feeder, "notes", "Aerial");
    expect(noted.trunks.find((trunk) => trunk.id === feeder)!.notes).toBe("Aerial");
    expect(updateTrunkField(noted, feeder, "notes", "").trunks.find((trunk) => trunk.id === feeder)).not.toHaveProperty("notes");
  });

  it("deletes a fiber cable with its strand data and splices but keeps schedule rows", () => {
    const { doc, feeder, closure } = plant();
    let next = setStrandField(doc, feeder, 1, "status", "lit");
    next = addSplice(next, closure).doc;
    next = setClosureCables(next, closure, [feeder]);
    next = { ...next, runs: addFiberCable(next, { label: "X", strands: 1, media: "OS2", scheduleRows: true }).doc.runs };
    const gone = deleteFiberCable(next, feeder);
    expect(gone.trunks.map((trunk) => trunk.id)).not.toContain(feeder);
    expect(gone).not.toHaveProperty("strands");
    expect(gone).not.toHaveProperty("splices");
    expect(gone.closures?.[0]?.cables).toEqual([]);
    expect(gone.runs).toHaveLength(next.runs.length);
  });
});

describe("splice points and splices", () => {
  it("finds the cables in a splice point from its list, the cable ends, and its splices", () => {
    const { doc, feeder, drop, closure } = plant();
    expect(cablesAtClosure(doc, closure).map((trunk) => trunk.id)).toEqual([feeder, drop]);
    const other = addFiberCable(doc, { label: "LAT-2", strands: 12, media: "OS2" });
    const listed = setClosureCables(other.doc, closure, [other.id, "missing"]);
    expect(listed.closures?.[0]?.cables).toEqual([other.id]);
    expect(cablesAtClosure(listed, closure).map((trunk) => trunk.id)).toEqual([feeder, drop, other.id]);
    const renamed = updateClosureField(doc, closure, "label", "SC-999");
    expect(cablesAtClosure(renamed, closure)).toEqual([]);
  });

  it("starts a new splice on the next free strands and next slot", () => {
    const { doc, feeder, drop, closure } = plant();
    const first = addSplice(doc, closure);
    const second = addSplice(first.doc, closure);
    const splices = second.doc.splices!;
    expect(splices[0]).toMatchObject({ tray: "1", slot: "1", fromTrunk: feeder, fromStrand: 1, toTrunk: drop, toStrand: 1, type: "fusion" });
    expect(splices[1]).toMatchObject({ tray: "1", slot: "2", fromStrand: 2, toStrand: 2 });
    expect(addSplice(doc, "nope").id).toBe("");
  });

  it("splices a block straight through and skips strands already spliced there", () => {
    const { doc, feeder, drop, closure } = plant();
    const one = addSplice(doc, closure).doc;
    const result = spliceStraightThrough(one, closure, {
      fromTrunk: feeder,
      fromStart: 1,
      toTrunk: drop,
      toStart: 13,
      count: 12,
      tray: "2",
      type: "fusion",
    });
    expect(result.added).toBe(11);
    expect(result.skipped).toBe(1);
    const added = result.doc.splices!.filter((splice) => splice.tray === "2");
    expect(added[0]).toMatchObject({ fromStrand: 2, toStrand: 14, slot: "1" });
    expect(added[10]).toMatchObject({ fromStrand: 12, toStrand: 24, slot: "11" });
    const past = spliceStraightThrough(one, closure, { fromTrunk: feeder, fromStart: 20, toTrunk: drop, toStart: 20, count: 10 });
    expect(past.added).toBe(5);
    expect(past.skipped).toBe(5);
  });

  it("edits and deletes splices, and a deleted splice point takes its splices", () => {
    const { doc, closure } = plant();
    const added = addSplice(doc, closure);
    const edited = updateSpliceField(added.doc, added.id, "loss", "0.03");
    expect(edited.splices?.[0]?.loss).toBe("0.03");
    expect(updateSpliceField(edited, added.id, "toStrand", "abc").splices?.[0]?.toStrand).toBe(0);
    expect(deleteSplices(edited, [added.id])).not.toHaveProperty("splices");
    const gone = deleteClosure(edited, closure);
    expect(gone).not.toHaveProperty("closures");
    expect(gone).not.toHaveProperty("splices");
  });
});

describe("strand tracing", () => {
  it("follows one strand across two splice points from A end to Z end and adds the loss", () => {
    const base = plant();
    let doc = base.doc;
    const { feeder, drop, closure } = base;
    const lateral = addFiberCable(doc, { label: "LAT-3", strands: 12, media: "OS2", aEnd: "PED-7", zEnd: "Building 3" });
    doc = lateral.doc;
    const pedestal = addClosure(doc, { label: "PED-7", kind: "pedestal" });
    doc = pedestal.doc;
    doc = spliceStraightThrough(doc, closure, { fromTrunk: feeder, fromStart: 5, toTrunk: drop, toStart: 9, count: 1 }).doc;
    doc = updateSpliceField(doc, doc.splices![0]!.id, "loss", "0.05");
    doc = spliceStraightThrough(doc, pedestal.id, { fromTrunk: drop, fromStart: 9, toTrunk: lateral.id, toStart: 2, count: 1, type: "mechanical" })
      .doc;
    doc = updateSpliceField(doc, doc.splices![1]!.id, "loss", "0.3 dB");
    doc = setStrandField(doc, feeder, 5, "aEnd", "core-1 Eth1/1");
    doc = setStrandField(doc, lateral.id, 2, "zEnd", "B3 ONT");
    doc = setStrandField(doc, feeder, 5, "circuit", "CKT-77");

    // Start from the middle cable: the path still runs A to Z.
    const trace = traceStrand(doc, drop, 9);
    expect(trace.warning).toBe("");
    expect(trace.splices).toBe(2);
    expect(trace.totalLoss).toBeCloseTo(0.35);
    expect(trace.lossCount).toBe(2);
    expect(trace.hops.map((hop) => hop.kind)).toEqual(["end", "strand", "splice", "strand", "splice", "strand", "end"]);
    expect(trace.hops[0]).toMatchObject({ kind: "end", side: "A", place: "MDF-FP1", detail: "core-1 Eth1/1" });
    expect(trace.hops[1]).toMatchObject({ kind: "strand", cable: "FDR-1", strand: 5, circuit: "CKT-77" });
    expect(trace.hops[2]).toMatchObject({ kind: "splice", place: "SC-101", loss: "0.05" });
    expect(trace.hops[5]).toMatchObject({ kind: "strand", cable: "LAT-3", strand: 2 });
    expect(trace.hops[6]).toMatchObject({ kind: "end", side: "Z", place: "Building 3", detail: "B3 ONT" });
    expect(traceLines(trace)[2]).toBe("Splice: SC-101 · splice closure · Pole 14 · Tray 1, slot 1 (fusion, 0.05 dB)");
    // Tracing from either end gives the same path.
    expect(traceStrand(doc, feeder, 5).hops.map((hop) => hop.kind)).toEqual(trace.hops.map((hop) => hop.kind));
  });

  it("traces an unspliced strand as one cable and warns on a bad strand", () => {
    const { doc, feeder } = plant();
    const trace = traceStrand(doc, feeder, 7);
    expect(trace.hops.map((hop) => hop.kind)).toEqual(["end", "strand", "end"]);
    expect(trace.totalLoss).toBeNull();
    expect(traceStrand(doc, feeder, 30).warning).toMatch(/1 to 24/);
    expect(traceStrand(doc, "nope", 1).warning).toMatch(/fiber cable/);
  });

  it("does not loop on a ring of splices", () => {
    const { doc, feeder, drop, closure } = plant();
    let next = spliceStraightThrough(doc, closure, { fromTrunk: feeder, fromStart: 1, toTrunk: drop, toStart: 1, count: 1 }).doc;
    const other = addClosure(next, { label: "SC-202" });
    next = spliceStraightThrough(other.doc, other.id, { fromTrunk: drop, fromStart: 1, toTrunk: feeder, toStart: 1, count: 1 }).doc;
    const trace = traceStrand(next, feeder, 1);
    expect(trace.hops.length).toBeLessThan(12);
  });
});

describe("fiber checks, reports, pictures, and history", () => {
  it("warns about strands past a cable, unknown cables, and a strand spliced too often", () => {
    const { doc, feeder, drop, closure } = plant();
    let next = spliceStraightThrough(doc, closure, { fromTrunk: feeder, fromStart: 1, toTrunk: drop, toStart: 1, count: 1 }).doc;
    const second = addSplice(next, closure);
    next = updateSpliceField(second.doc, second.id, "fromStrand", "1");
    next = updateSpliceField(next, second.id, "toTrunk", "ghost");
    const third = addSplice(next, closure);
    next = updateSpliceField(third.doc, third.id, "fromStrand", "1");
    next = updateSpliceField(next, third.id, "toStrand", "40");
    const messages = validateFiber(next).map((warning) => warning.message);
    expect(messages.some((message) => message.includes("ghost, which is not a fiber cable"))).toBe(true);
    expect(messages.some((message) => message.includes("strand 40 of DRP-7, which has 24"))).toBe(true);
    expect(messages.some((message) => message.includes("Strand 1 of FDR-1 is spliced 3 times."))).toBe(true);
    expect(messages.some((message) => message.includes("spliced 3 times in SC-101"))).toBe(true);
    expect(validateFiber(plant().doc)).toEqual([]);
  });

  it("writes strand and splice reports", () => {
    const { doc, feeder, drop, closure } = plant();
    let next = setStrandField(doc, feeder, 13, "status", "lit");
    next = spliceStraightThrough(next, closure, { fromTrunk: feeder, fromStart: 13, toTrunk: drop, toStart: 1, count: 1, tray: "1" }).doc;
    const strands = strandReportRows(next, feeder);
    expect(strands).toHaveLength(25);
    expect(strands[0]).toContain("Tube color");
    expect(strands[13]).toEqual(
      expect.arrayContaining(["FDR-1", "13", "2", "Orange", "Blue", "OS2", "lit", "MDF-FP1", "SC-101", "SC-101"]),
    );
    expect(strandReportRows(next)).toHaveLength(49);
    const splices = spliceReportRows(next);
    expect(splices).toHaveLength(2);
    expect(splices[1]).toEqual(
      expect.arrayContaining(["SC-101", "splice closure", "Pole 14", "FDR-1", "13", "Orange / Blue", "DRP-7", "1", "Blue / Blue", "fusion"]),
    );
  });

  it("draws strands and splices with escaped text and the colors the caller passes", () => {
    const { doc, feeder, drop, closure } = plant();
    let next = updateTrunkField(doc, feeder, "label", "FDR <1> & \"main\"");
    next = setStrandField(next, feeder, 2, "status", "lit");
    next = setStrandField(next, feeder, 3, "circuit", "CKT-9");
    next = spliceStraightThrough(next, closure, { fromTrunk: feeder, fromStart: 1, toTrunk: drop, toStart: 1, count: 3 }).doc;
    const strands = strandsSvg(next, feeder, { background: "var(--bg)", ink: "var(--ink)", inkSoft: "var(--ink-soft)" });
    expect(strands).toContain("FDR &lt;1&gt; &amp; &quot;main&quot;");
    expect(strands).not.toContain("<1>");
    expect(strands.match(/data-strand="/g)).toHaveLength(24);
    expect(strands.match(/data-tube="/g)).toHaveLength(2);
    expect(strands).toContain('data-status="lit"');
    expect(strands).toContain('fill="var(--bg)"');
    expect(strands).toContain("#1565c0");
    const transparent = strandsSvg(next, feeder, { background: null });
    expect(transparent).not.toContain("data-page-background");
    const diagram = spliceDiagramSvg(next, closure);
    expect(diagram.match(/data-splice="/g)).toHaveLength(3);
    expect(diagram).toContain("FDR &lt;1&gt;");
    expect(spliceDiagramSvg(next, "missing")).toContain("Choose a splice point.");
    expect(strandsSvg(next, "missing")).toContain("Choose a fiber cable.");
  });

  it("lists strand, splice point, and splice changes in history compare", () => {
    const { doc, feeder, closure } = plant();
    let next = setStrandField(doc, feeder, 4, "status", "reserved");
    next = addSplice(next, closure).doc;
    next = updateTrunkField(next, feeder, "jacket", "OSP");
    const diff = diffCableText(JSON.stringify(doc), JSON.stringify(next));
    expect(diff.summary).toEqual(
      expect.arrayContaining([
        `Added strand ${feeder} 4.`,
        "Added splice splice-1.",
        `Changed trunk \`${feeder}\` jacket from none to \`OSP\`.`,
      ]),
    );
    expect(fiberDiffLines(next).size).toBe(3);
    expect(diffCableText(JSON.stringify(next), JSON.stringify(next)).summary).toEqual(["0 added", "0 removed", "0 changed"]);
  });
});

describe("fiber data in the library", () => {
  let cleanup = async () => {};
  const api = app();

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("saves fiber data and lists cable, splice point, and circuit labels for search", async () => {
    const { doc, feeder } = plant();
    const next = setStrandField(doc, feeder, 1, "circuit", "CKT-4242");
    const saved = await request(api).put("/api/cablemaps/file").set(json).send({ path: "Plant.cablemap.json", document: next });
    expect(saved.status).toBe(200);
    const opened = await request(api).get("/api/cablemaps/file").query({ path: saved.body.path }).set("Host", HOST);
    expect(opened.body.document.closures[0].label).toBe("SC-101");
    expect(opened.body.document.strands[0].circuit).toBe("CKT-4242");
    const listed = await request(api).get("/api/cablemaps").set("Host", HOST);
    expect(listed.body.maps[0].fiber).toEqual(expect.arrayContaining(["FDR-1", "DRP-7", "SC-101", "CKT-4242"]));
    const plain = await request(api).put("/api/cablemaps/file").set(json).send({ path: "Plain.cablemap.json", document: templateSingleIdf() });
    expect(plain.status).toBe(200);
    const again = await request(api).get("/api/cablemaps").set("Host", HOST);
    const plainSummary = again.body.maps.find((map: { path: string }) => map.path === "Plain.cablemap.json");
    expect(plainSummary).not.toHaveProperty("fiber");
  });
});
