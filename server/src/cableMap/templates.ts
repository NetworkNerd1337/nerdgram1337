/**
 * Shipped cable map templates. These are not Mermaid files. The gallery
 * lists them, and choosing one opens an unsaved draft in the cable editor.
 */

import { applyLabelPattern } from "./parse.js";
import { addFiberTrunk, templateMdfTwoIdfs, templateSingleIdf } from "./grid.js";
import { blankEnd, blankRun, emptyCableMap, runId, type CableEnd, type CableMapDocument, type CableRun } from "./model.js";

export const CABLE_TEMPLATE_CATEGORY = "Cable maps";

export type CableTemplate = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  /** Short lines for the gallery card. Not a Mermaid preview. */
  summary: readonly string[];
  build: () => CableMapDocument;
};

function end(partial: Partial<CableEnd>): CableEnd {
  return { ...blankEnd(), ...partial };
}

function horizontal(
  index: number,
  source: Partial<CableEnd>,
  destination: Partial<CableEnd>,
  extra: Partial<Pick<CableRun, "media" | "connector" | "pairs" | "length" | "jacket" | "color" | "pathway" | "status" | "label">>,
): CableRun {
  const run = blankRun(runId(index));
  run.source = end(source);
  run.destination = end(destination);
  run.media = extra.media ?? "Cat6";
  run.connector = extra.connector ?? "RJ45";
  run.pairs = extra.pairs ?? "4";
  run.length = extra.length ?? "25 m";
  run.jacket = extra.jacket ?? "plenum";
  run.color = extra.color ?? "blue";
  run.pathway = extra.pathway ?? "tray";
  run.status = extra.status ?? "planned";
  run.label = extra.label ?? "";
  return run;
}

/** One closet, a patch panel, and desk outlets. */
export function templateBranchOffice(): CableMapDocument {
  const doc = { ...emptyCableMap("Branch office"), panelSize: 24 };
  const runs: CableRun[] = [];
  for (let port = 1; port <= 8; port += 1) {
    const run = horizontal(
      runs.length,
      { building: "Oak", floor: "1", room: "Closet", rack: "R01", ru: "20", panel: "PP1", port: String(port) },
      { building: "Oak", floor: "1", room: "Open", outlet: `D1-${port}` },
      { length: "18 m", pathway: "J-hook" },
    );
    run.label = applyLabelPattern(doc.labelPattern, run.source);
    runs.push(run);
  }
  return { ...doc, runs };
}

/** An MDF and two building IDFs on a fiber backbone, plus one copper drop. */
export function templateCampus(): CableMapDocument {
  let doc = emptyCableMap("Campus backbone");
  doc = addFiberTrunk(doc, {
    label: "North-South",
    strands: 6,
    media: "OM4",
    connector: "LC",
    source: { building: "North", floor: "1", room: "MDF", rack: "R01", panel: "FPP1" },
    destination: { building: "South", floor: "1", room: "IDF", rack: "R01", panel: "FPP1" },
  });
  doc = addFiberTrunk(doc, {
    label: "North-West",
    strands: 6,
    media: "OM4",
    connector: "LC",
    source: { building: "North", floor: "1", room: "MDF", rack: "R01", panel: "FPP2" },
    destination: { building: "West", floor: "1", room: "IDF", rack: "R01", panel: "FPP1" },
  });
  doc = stampTrunkRuns(doc, "150 m", "OSP");
  const drop = horizontal(
    doc.runs.length,
    { building: "North", floor: "1", room: "MDF", rack: "R01", ru: "24", panel: "PP1", port: "1" },
    { building: "North", floor: "1", room: "Office", outlet: "W1-1" },
    { media: "Cat6A", length: "22 m" },
  );
  drop.label = applyLabelPattern(doc.labelPattern, drop.source);
  return { ...doc, runs: [...doc.runs, drop] };
}

/** Top-of-rack copper and fiber to the servers in the next rack. */
export function templateDataCenterRow(): CableMapDocument {
  const doc = { ...emptyCableMap("Data center row"), panelSize: 24 };
  const runs: CableRun[] = [];
  for (let port = 1; port <= 4; port += 1) {
    const copper = horizontal(
      runs.length,
      { building: "DC1", floor: "1", room: "Row-A", rack: "R12", ru: "42", panel: "PP1", port: String(port) },
      { building: "DC1", floor: "1", room: "Row-A", rack: "R13", ru: "10", panel: "NIC", port: String(port) },
      { media: "Cat6A", length: "3 m", pathway: "tray" },
    );
    copper.label = `TOR-CU-${String(port).padStart(2, "0")}`;
    runs.push(copper);
    const fiber = horizontal(
      runs.length,
      { building: "DC1", floor: "1", room: "Row-A", rack: "R12", ru: "41", panel: "FPP1", port: String(port) },
      { building: "DC1", floor: "1", room: "Row-A", rack: "R13", ru: "10", panel: "FNIC", port: String(port) },
      { media: "OM4", connector: "LC", pairs: "1", length: "3 m", color: "aqua" },
    );
    fiber.label = `TOR-FO-${String(port).padStart(2, "0")}`;
    runs.push(fiber);
  }
  return { ...doc, runs };
}

/** An MDF and a closet on each floor, tied with riser fiber. */
export function templateMultiFloor(): CableMapDocument {
  let doc = emptyCableMap("Multi-floor riser");
  doc = addFiberTrunk(doc, {
    label: "Riser-2",
    strands: 6,
    media: "OS2",
    connector: "LC",
    source: { building: "Tower", floor: "1", room: "MDF", rack: "R01", panel: "FPP1" },
    destination: { building: "Tower", floor: "2", room: "IDF2", rack: "R01", panel: "FPP1" },
  });
  doc = addFiberTrunk(doc, {
    label: "Riser-3",
    strands: 6,
    media: "OS2",
    connector: "LC",
    source: { building: "Tower", floor: "1", room: "MDF", rack: "R01", panel: "FPP2" },
    destination: { building: "Tower", floor: "3", room: "IDF3", rack: "R01", panel: "FPP1" },
  });
  doc = stampTrunkRuns(doc, "40 m", "riser");
  const extra: CableRun[] = [];
  for (const floor of [
    { floor: "2", room: "IDF2", outlet: "W2-1" },
    { floor: "3", room: "IDF3", outlet: "W3-1" },
  ]) {
    const run = horizontal(
      doc.runs.length + extra.length,
      { building: "Tower", floor: floor.floor, room: floor.room, rack: "R01", ru: "24", panel: "PP1", port: "1" },
      { building: "Tower", floor: floor.floor, room: "Office", outlet: floor.outlet },
      { length: "28 m", jacket: "riser", pathway: "riser" },
    );
    run.label = applyLabelPattern(doc.labelPattern, run.source);
    extra.push(run);
  }
  return { ...doc, runs: [...doc.runs, ...extra] };
}

const CABLE_TEMPLATE_DEFS: readonly CableTemplate[] = [
  {
    id: "cable-single-idf",
    title: "Single IDF",
    description: "One closet, a 24-port panel, and twelve planned Cat6 runs to wall outlets.",
    tags: ["idf", "horizontal", "cat6"],
    summary: ["12 runs", "Cat6", "Building B1"],
    build: templateSingleIdf,
  },
  {
    id: "cable-mdf-two-idfs",
    title: "MDF and two IDFs",
    description: "A main closet and two IDFs on OM4 trunks, plus one horizontal run.",
    tags: ["mdf", "idf", "fiber"],
    summary: ["13 runs", "OM4 and Cat6A", "B1"],
    build: () => stampTrunkRuns(templateMdfTwoIdfs(), "40 m", "riser"),
  },
  {
    id: "cable-branch-office",
    title: "Branch office",
    description: "A small office with one telecom closet, a patch panel, and desk outlets.",
    tags: ["branch", "closet", "outlets"],
    summary: ["8 runs", "Cat6", "Oak"],
    build: templateBranchOffice,
  },
  {
    id: "cable-campus",
    title: "Campus backbone",
    description: "An MDF plus an IDF in each of two buildings, tied with a fiber backbone.",
    tags: ["campus", "mdf", "backbone"],
    summary: ["13 runs", "OM4 and Cat6A", "North, South, West"],
    build: templateCampus,
  },
  {
    id: "cable-data-center-row",
    title: "Data center row",
    description: "Top-of-rack switching with copper and fiber to the servers in the next rack.",
    tags: ["data center", "tor", "fiber"],
    summary: ["8 runs", "Cat6A and OM4", "DC1"],
    build: templateDataCenterRow,
  },
  {
    id: "cable-multi-floor",
    title: "Multi-floor riser",
    description: "An MDF and a closet on each floor, connected with riser fiber.",
    tags: ["riser", "mdf", "floors"],
    summary: ["14 runs", "OS2 and Cat6", "Tower"],
    build: templateMultiFloor,
  },
];

/** Card lines taken from the schedule so the preview cannot drift from the runs. */
export function templateSummary(doc: CableMapDocument): readonly string[] {
  const media = [...new Set(doc.runs.map((run) => run.media.trim()).filter(Boolean))];
  const sites = [...new Set(doc.runs.flatMap((run) => [run.source.building, run.destination.building].map((part) => part.trim()).filter(Boolean)))];
  const count = doc.runs.length;
  return [
    `${count} ${count === 1 ? "run" : "runs"}`,
    media.length > 0 ? media.join(" and ") : "Cable",
    sites.length > 0 ? sites.join(", ") : "Site",
  ];
}

export const CABLE_TEMPLATES: readonly CableTemplate[] = CABLE_TEMPLATE_DEFS.map((item) => ({
  ...item,
  summary: templateSummary(item.build()),
}));

function stampTrunkRuns(doc: CableMapDocument, length: string, jacket: string): CableMapDocument {
  return {
    ...doc,
    runs: doc.runs.map((run) => (run.trunkId && !run.length.trim() ? { ...run, length, jacket: run.jacket.trim() || jacket } : run)),
  };
}

export function isCableTemplateId(id: string): boolean {
  return CABLE_TEMPLATES.some((item) => item.id === id);
}

export function cableTemplateById(id: string): CableMapDocument | null {
  const found = CABLE_TEMPLATES.find((item) => item.id === id);
  return found ? found.build() : null;
}
