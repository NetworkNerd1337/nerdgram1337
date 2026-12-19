import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inspectTags } from "../src/diagramInspect.js";
import {
  clearLayerTags,
  deviceTag,
  deviceTagId,
  layerChoices,
  layersLockMessage,
  parseElementTags,
} from "../src/diagramLayers.js";
import { clearDiagramLintCache } from "../src/diagramLintCache.js";
import { diagramTitles } from "../src/diagramTitles.js";
import { applyDiagramPatch, parseDiagram } from "../src/frontMatter.js";
import { renameItem } from "../src/fsStore.js";
import { checkDeviceTagUse, linkedDataDiagnostics, linkedUse, type LinkedDocSet } from "../src/linkedDataLint.js";
import { clearLinkedDocCache, readLinkedDoc } from "../src/linkedDocLoader.js";
import { lintDiagramSource } from "../src/mermaidSyntax.js";
import { deviceBlock, deviceIndex, deviceUnits } from "../src/racks/diagramDevices.js";
import { blankRow, emptyRackElevation, type RackDevice, type RackElevationDocument, type RackPdu } from "../src/racks/model.js";
import { createToolDocument, readToolDocument } from "../src/toolDocuments.js";
import { makeTempDataDir } from "./helpers.js";

/** Synthetic elevation. Names and models are made up. */
function elevation(): RackElevationDocument {
  const doc = emptyRackElevation("Lab racks");
  doc.racks = [{ ...blankRow("racks", "r1"), name: "R01", heightU: "42" }] as RackElevationDocument["racks"];
  doc.devices = [
    {
      ...(blankRow("devices", "d1") as RackDevice),
      rack: "R01",
      position: "40",
      heightU: "2",
      face: "Front",
      name: "core-sw-01",
      role: "Switch",
      manufacturer: "Example",
      model: "X9000",
      status: "Active",
      psu1Pdu: "PDU-A",
      psu1Outlet: "5",
      psu2Pdu: "PDU-B",
      psu2Outlet: "5",
    },
    { ...(blankRow("devices", "d2") as RackDevice), rack: "R01", position: "38", heightU: "1", name: "edge-fw-01", status: "Planned" },
  ];
  doc.pdus = [
    { ...(blankRow("pdus", "p1") as RackPdu), rack: "R01", name: "PDU-A", feed: "A" },
    { ...(blankRow("pdus", "p2") as RackPdu), rack: "R01", name: "PDU-B", feed: "B" },
  ];
  return doc;
}

const SOURCE = [
  "---",
  "nerdgram:",
  "  layers: true",
  "  rackElevations:",
  "    - Lab.racks.json",
  "---",
  "flowchart LR",
  "  A[core-sw-01] --> B[edge-fw-01]",
  "  B --> C[spare]",
  "  %% nerdgram:tag A device:CORE-SW-01",
  "  %% nerdgram:tag C device:ghost-01",
  "  %% nerdgram:tag A>B device:not-a-node",
  "",
].join("\n");

function docSet(): LinkedDocSet {
  return {
    ipPlans: [],
    cableMaps: [],
    circuitInventories: [],
    rackElevations: [{ path: "Lab.racks.json", status: "ready", document: elevation() }],
  };
}

describe("device tags", () => {
  it("encode a name with spaces and read it back", () => {
    expect(deviceTag("core sw 01")).toBe("device:core%20sw%2001");
    expect(deviceTagId("device:core%20sw%2001")).toBe("core sw 01");
    expect(deviceTagId("device:")).toBeNull();
    expect(deviceTagId("cable:X")).toBeNull();
  });

  it("are ID tags: no view, and they never keep layers on", () => {
    const tags = parseElementTags(SOURCE);
    expect(layerChoices(tags).free).toBe(false);
    expect(layersLockMessage(SOURCE)).toBeNull();
    expect(clearLayerTags(SOURCE, "all").removed).toBe(0);
    const cleared = clearLayerTags(SOURCE, "device");
    expect(cleared.removed).toBe(3);
    expect(cleared.source).not.toContain("device:");
  });
});

describe("nerdgram.rackElevations", () => {
  it("parses the list and writes and clears it", () => {
    expect(parseDiagram(SOURCE).rackElevations).toEqual(["Lab.racks.json"]);
    const added = applyDiagramPatch("flowchart LR\n  A --> B\n", { rackElevations: ["Racks/Lab.racks.json"] });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.source).toContain("rackElevations:");
    expect(parseDiagram(added.source).rackElevations).toEqual(["Racks/Lab.racks.json"]);
    const cleared = applyDiagramPatch(added.source, { rackElevations: null });
    expect(cleared.ok && cleared.source).not.toContain("rackElevations");
  });
});

describe("device checks", () => {
  it("reads device tags on nodes only, case ignored", () => {
    expect(linkedUse(SOURCE).devices.map((item) => item.id)).toEqual(["CORE-SW-01", "ghost-01"]);
  });

  it("reports a device no linked elevation lists, on its tag", () => {
    const found = linkedDataDiagnostics(linkedUse(SOURCE), docSet());
    expect(found.map((item) => [item.ruleId, item.line, item.message])).toEqual([
      ["linked-unknown-device", 11, "Device ghost-01 is not in a linked rack elevation."],
    ]);
    const item = found[0]!;
    expect(SOURCE.slice(item.from, item.to)).toBe("device:ghost-01");
  });

  it("waits while an elevation loads, and reports a missing one", () => {
    expect(checkDeviceTagUse(linkedUse(SOURCE), [{ path: "Lab.racks.json", status: "loading" }]).unknown).toEqual([]);
    const missing = linkedDataDiagnostics(linkedUse(SOURCE), { ...docSet(), rackElevations: [{ path: "Lab.racks.json", status: "missing" }] });
    expect(missing.map((item) => item.message)).toEqual(["The linked rack elevation Lab.racks.json is not in this library."]);
  });

  it("can be switched off", () => {
    expect(linkedDataDiagnostics(linkedUse(SOURCE), docSet(), { rules: { "linked-unknown-device": false } })).toEqual([]);
  });
});

describe("device details", () => {
  it("shows the rack, units, face, status, model, and PSU feeds", () => {
    const index = deviceIndex([elevation()]);
    expect(deviceUnits({ position: "40", heightU: "2" })).toBe("U40–U41");
    expect(deviceUnits({ position: "", heightU: "1" })).toBe("");
    expect(deviceBlock("CORE-SW-01", index)).toEqual([
      "Device core-sw-01",
      "Rack R01 · U40–U41 · Front face",
      "Status: Active · Switch",
      "Example X9000",
      "PSU 1: PDU-A (feed A), outlet 5",
      "PSU 2: PDU-B (feed B), outlet 5",
    ]);
    expect(deviceBlock("ghost-01", index)).toEqual(["Device ghost-01 · not in a linked rack elevation"]);
  });

  it("puts a tagged device in the inspector's Physical section with its elevation", () => {
    const entries = inspectTags(["device:core-sw-01", "device:ghost-01", "l2"], {
      rackElevations: [{ path: "Lab.racks.json", document: elevation() }],
    });
    expect(entries.map((entry) => [entry.kind, entry.tag, entry.known, entry.path, entry.source])).toEqual([
      ["physical", "device:core-sw-01", true, "Lab.racks.json", "rackElevations"],
      ["physical", "device:ghost-01", false, undefined, undefined],
    ]);
    expect(entries[0]?.lines[1]).toBe("Rack R01 · U40–U41 · Front face");
  });

  it("adds hover text to a tagged node", () => {
    const titles = diagramTitles(SOURCE, { rackElevations: [elevation()] });
    expect(titles.nodes.get("A")?.[0]).toBe("Device core-sw-01");
    expect(titles.nodes.get("C")).toEqual(["Device ghost-01 · not in a linked rack elevation"]);
  });
});

describe("rack elevation links in the library", () => {
  let dir = "";
  let cleanup = async () => {};

  beforeEach(async () => {
    clearDiagramLintCache();
    clearLinkedDocCache();
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    await createToolDocument({ path: "Lab.racks.json", document: elevation() });
    await fs.writeFile(path.join(dir, "Linked.mmd"), SOURCE, "utf8");
  });

  afterEach(async () => {
    clearDiagramLintCache();
    clearLinkedDocCache();
    await cleanup();
  });

  it("checks a diagram against the elevation on disk", async () => {
    const found = await lintDiagramSource(SOURCE, { linkedDocs: readLinkedDoc });
    expect(found.filter((item) => item.ruleId.startsWith("linked-")).map((item) => item.message)).toEqual([
      "Device ghost-01 is not in a linked rack elevation.",
    ]);
  });

  it("rewrites nerdgram.rackElevations when the elevation moves, and leaves the elevation as it was", async () => {
    const before = await readToolDocument("Lab.racks.json", "racks");
    await renameItem("Lab.racks.json", "Sites/Lab.racks.json", { updateLinks: true });
    const diagram = await fs.readFile(path.join(dir, "Linked.mmd"), "utf8");
    expect(parseDiagram(diagram).rackElevations).toEqual(["Sites/Lab.racks.json"]);
    expect(diagram).toContain("%% nerdgram:tag A device:CORE-SW-01");
    const after = await readToolDocument("Sites/Lab.racks.json", "racks");
    expect(after.document).toEqual(before.document);
  });
});
