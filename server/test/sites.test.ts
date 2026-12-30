import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { blankCircuit, emptyCircuitInventory, type Circuit } from "../src/circuits/model.js";
import { readZip } from "../src/diagramImport/zip.js";
import { blankStep, emptyRunbook } from "../src/runbooks/model.js";
import { archiveNames, archiveStem, safeSegment, tarGzArchive, zipArchive } from "../src/sites/archive.js";
import { diffSiteText } from "../src/sites/diff.js";
import { rewriteSiteLinks } from "../src/sites/links.js";
import {
  addSiteLinks,
  detailsFromRack,
  emptyRowChoice,
  emptySite,
  moveSiteLink,
  normalizeSite,
  removeSiteLinks,
  replaceSiteLink,
  siteCsvRows,
  siteFileName,
  siteLinkPath,
  withLinkRows,
  type RowChoice,
} from "../src/sites/model.js";
import { linksOutside, sitePage, siteSuggestions, type LoadedLink } from "../src/sites/page.js";
import { circuitsForSite, planForSite, planRows, selectCircuits } from "../src/sites/rows.js";
import { otherSite, sharedInventory, sharedPlan } from "./siteTestData.js";

const choice = (part: Partial<RowChoice>): RowChoice => ({ ...emptyRowChoice(), ...part });

describe("site package model", () => {
  it("keeps only links that name a library document", () => {
    for (const bad of [
      "/etc/passwd.mmd",
      "../Other.mmd",
      "Sites/../../Other.racks.json",
      ".meta/tokens.json",
      ".meta/history/Core.mmd",
      "Sites/.hidden/Core.mmd",
      "C:/Sites/Core.mmd",
      "C:\\Sites\\Core.mmd",
      "Sites//Core.mmd",
      "Notes.txt",
      "Campus.network.json",
      "Other.site.json",
      ".mmd",
      "",
      42,
    ]) {
      expect(siteLinkPath(bad), String(bad)).toBeNull();
    }
    expect(siteLinkPath(" Sites\\Core.mmd ")).toBe("Sites/Core.mmd");
    const doc = normalizeSite({
      ...emptySite("Lab"),
      links: ["Core.mmd", { path: "core.MMD" }, { path: "../Other.mmd" }, { path: ".meta/tokens.json" }, null, { path: "Lab.racks.json", rows: { match: ["Lab"] } }],
      surprise: true,
    });
    // One link per document, and a rack elevation is always whole.
    expect(doc?.links).toEqual([{ path: "Core.mmd" }, { path: "Lab.racks.json" }]);
    expect(doc).not.toHaveProperty("surprise");
  });

  it("reads a damaged row choice as no rows, never as the whole document", () => {
    for (const rows of [{}, [], "all", 7, { match: "Lab" }]) {
      const doc = normalizeSite({ ...emptySite("Lab"), links: [{ path: "WAN.circuits.json", rows }] });
      expect(doc?.links[0]?.rows, JSON.stringify(rows)).toEqual(emptyRowChoice());
    }
  });

  it("refuses another kind and a newer schema", () => {
    expect(normalizeSite({ kind: "nerdgram.racks", version: 1 })).toBeNull();
    expect(normalizeSite({ ...emptySite("Lab"), schemaVersion: 2 })).toBeNull();
    expect(normalizeSite([])).toBeNull();
  });

  it("adds, orders, replaces, and removes links without touching the others", () => {
    const start = addSiteLinks(emptySite("Lab"), ["A.mmd", "Lab.racks.json", "B.mmd", "a.mmd", "Notes.txt"]);
    expect(start.links.map((link) => link.path)).toEqual(["A.mmd", "Lab.racks.json", "B.mmd"]);
    expect(addSiteLinks(start, ["A.mmd"])).toBe(start);
    // Up and Down move among documents of the same type.
    expect(moveSiteLink(start, "B.mmd", "up").links.map((link) => link.path)).toEqual(["B.mmd", "Lab.racks.json", "A.mmd"]);
    expect(moveSiteLink(start, "A.mmd", "up")).toBe(start);
    expect(removeSiteLinks(start, ["a.MMD"]).links.map((link) => link.path)).toEqual(["Lab.racks.json", "B.mmd"]);
    const partial = withLinkRows(addSiteLinks(start, ["WAN.circuits.json"]), "WAN.circuits.json", choice({ match: ["Lab"] }));
    expect(replaceSiteLink(partial, "WAN.circuits.json", "New.circuits.json").links.at(-1)).toEqual({ path: "New.circuits.json", rows: choice({ match: ["Lab"] }) });
    expect(replaceSiteLink(partial, "WAN.circuits.json", "Plan.ipplan.json").links.at(-1)).toEqual({ path: "Plan.ipplan.json" });
    expect(replaceSiteLink(start, "A.mmd", "../Other.mmd")).toBe(start);
    expect(siteCsvRows(partial).slice(1).map((row) => row[3])).toEqual(["Whole document", "Whole document", "Whole document", "Only this site's rows"]);
  });

  it("moves links with a renamed document or folder and keeps the row choice", () => {
    const rows = choice({ match: ["Lab"] });
    const doc = { ...emptySite("Lab"), links: [{ path: "Sites/WAN.circuits.json", rows }, { path: "Sites2/Core.mmd" }] };
    expect(rewriteSiteLinks(doc, "Sites", "Campus", true)?.links).toEqual([{ path: "Campus/WAN.circuits.json", rows }, { path: "Sites2/Core.mmd" }]);
    expect(rewriteSiteLinks(doc, "sites/wan.circuits.json", "Carriers.circuits.json", false)?.links[0]).toEqual({ path: "Carriers.circuits.json", rows });
    expect(rewriteSiteLinks(doc, "Other.mmd", "New.mmd", false)).toBeNull();
  });

  it("fills only the empty details from a rack elevation", () => {
    const doc = emptySite("Lab");
    doc.fields.address = "Kept";
    expect(detailsFromRack(doc, { site: "Lab A", address: "1 Example Way", contact: " " })).toEqual({ siteName: "Lab A" });
    expect(detailsFromRack(doc, {})).toBeNull();
  });

  it("names a file and compares two versions by document name", () => {
    expect(siteFileName("Lab: A/B")).toBe("Lab- A-B.site.json");
    const before = addSiteLinks(emptySite("Lab"), ["Sites/Core.mmd", "WAN.circuits.json"]);
    const after = withLinkRows(removeSiteLinks(before, ["Sites/Core.mmd"]), "WAN.circuits.json", choice({ match: ["Lab A"] }));
    const text = JSON.stringify(diffSiteText(JSON.stringify(before), JSON.stringify(after)));
    expect(text).toContain("Core (diagram)");
    expect(text).toContain("matching Lab A");
  });
});

describe("rows of one site", () => {
  const inventory = (rows: Partial<Circuit>[]) => ({ ...emptyCircuitInventory("WAN"), circuits: rows.map((row, index) => ({ ...blankCircuit(`c${index + 1}`), ...row })) });

  it("matches either end of a circuit, ignoring case and outer spaces", () => {
    const doc = inventory([{ circuitId: "1", aSite: " lab a " }, { circuitId: "2", zSite: "LAB A" }, { circuitId: "3", aSite: "Lab A2" }, { circuitId: "4" }]);
    expect(circuitsForSite(doc, choice({ match: ["Lab A"] })).circuits.map((row) => row.circuitId)).toEqual(["1", "2"]);
    // A blank name matches nothing, not the rows with a blank site.
    expect(circuitsForSite(doc, choice({ match: ["", " "] })).circuits).toEqual([]);
    expect(circuitsForSite(doc, choice({ match: ["Nowhere"] })).circuits).toEqual([]);
  });

  it("adds and leaves out rows by hand, and new matching rows come along", () => {
    const doc = inventory([{ circuitId: "1", aSite: "Lab A" }, { circuitId: "2", aSite: "Lab A" }, { circuitId: "3", aSite: "Lab B" }]);
    const picked = choice({ match: ["Lab A"], add: [{ id: "c3", label: "3" }], omit: [{ id: "c1", label: "1" }] });
    expect(circuitsForSite(doc, picked).circuits.map((row) => row.circuitId)).toEqual(["2", "3"]);
    doc.circuits.push({ ...blankCircuit("c4"), circuitId: "4", zSite: "Lab A" });
    expect(circuitsForSite(doc, picked).circuits.map((row) => row.circuitId)).toEqual(["2", "3", "4"]);
  });

  it("does not follow a row id that now belongs to another row", () => {
    const picked = choice({ add: [{ id: "c1", label: "1 · Example Telecom" }] });
    const reused = inventory([{ circuitId: "9", carrier: "Sample Fiber" }]);
    expect(selectCircuits(reused, picked).lost).toEqual(picked.add);
    expect(circuitsForSite(reused, picked).circuits).toEqual([]);
    const imported = inventory([{ circuitId: "9", carrier: "Sample Fiber" }, { circuitId: "1", carrier: "Example Telecom" }]);
    expect(circuitsForSite(imported, picked).circuits.map((row) => row.circuitId)).toEqual(["1"]);
    // Two rows fit the label, so neither is certain.
    const twice = inventory([{ circuitId: "9" }, { circuitId: "1", carrier: "Example Telecom" }, { circuitId: "1", carrier: "Example Telecom" }]);
    expect(circuitsForSite(twice, picked).circuits).toEqual([]);
  });

  it("takes a plan's subnets, the hosts in them, and the VLANs they use, and nothing of another site", () => {
    const plan = sharedPlan();
    const part = planForSite(plan, choice({ match: ["Lab A"] }), ["Lab A.racks.json"]);
    expect(part.subnets.map((row) => row.prefix)).toEqual(["10.10.0.0/16", "10.10.10.0/24"]);
    expect(part.vlans.map((row) => row.vlanId)).toEqual(["10"]);
    expect(part.hosts.map((row) => row.hostname)).toEqual(["lab-a-host"]);
    expect(part.fields.ipv4Allocation).toBe("10.10.0.0/15");
    expect(part.overlapApprovals).toHaveLength(1);
    expect(part.rackElevations).toEqual(["Lab A.racks.json"]);
    expect(JSON.stringify(part)).not.toMatch(otherSite);
    // The shared plan itself still has both sites.
    expect(JSON.stringify(plan)).toMatch(otherSite);
    expect(JSON.stringify(circuitsForSite(sharedInventory(), choice({ match: ["Lab A"] })))).not.toMatch(otherSite);
  });

  it("does not bring another site's hosts with a supernet", () => {
    const plan = sharedPlan();
    plan.subnets.push({ ...plan.subnets[0]!, id: "s9", prefix: "10.10.99.0/24", location: "Lab B" });
    plan.hosts.push({ ...plan.hosts[0]!, id: "h9", hostname: "inside-lab-b", address: "10.10.99.5" });
    expect(planRows(plan, choice({ match: ["Lab A"] })).hostIds.has("h9")).toBe(false);
  });

  it("adds a VLAN picked by hand", () => {
    const part = planForSite(sharedPlan(), choice({ match: ["Lab A"], vlans: [{ id: "v3", label: "30 · Spare" }] }));
    expect(part.vlans.map((row) => row.vlanId)).toEqual(["10", "30"]);
  });
});

describe("site page", () => {
  const loaded = (link: LoadedLink["link"], content: NonNullable<LoadedLink["content"]>): LoadedLink => ({ link, kind: content.kind, status: "ok", content });
  const diagram = (path: string, source: string) => loaded({ path }, { kind: "diagrams", source, title: "" });

  const runbook = (name: string, target: string, fields: Partial<ReturnType<typeof emptyRunbook>["fields"]> = {}) => {
    const doc = emptyRunbook(name);
    doc.steps = [{ ...blankStep("s1", "Implementation"), task: "Change it", target }];
    Object.assign(doc.fields, fields);
    return doc;
  };

  it("lists upcoming changes by start, marks a passed window, and leaves out finished ones", () => {
    const doc = addSiteLinks(emptySite("Lab"), ["Core.mmd", "Linked.runbook.json"]);
    const linked = runbook("Linked", "", { plannedStart: "2030-05-02 10:00" });
    const page = sitePage(doc, [diagram("Core.mmd", "flowchart LR\n A"), loaded({ path: "Linked.runbook.json" }, { kind: "runbooks", document: linked })], {
      now: new Date(2030, 0, 1),
      runbooks: [
        { path: "Linked.runbook.json", document: linked },
        { path: "Late.runbook.json", document: runbook("Late", "Core.mmd", { plannedStart: "2029-12-01 10:00", plannedEnd: "2029-12-01 11:00" }) },
        { path: "Done.runbook.json", document: runbook("Done", "Core.mmd", { outcome: "Successful" }) },
        { path: "Other.runbook.json", document: runbook("Other", "Elsewhere.mmd") },
        { path: "Open.runbook.json", document: runbook("Open", "core.mmd") },
      ],
    });
    expect(page.changes.map((change) => [change.name, change.linked, change.past])).toEqual([
      ["Late", false, true],
      ["Linked", true, false],
      ["Open", false, false],
    ]);
    expect(page.changes[0]?.targets).toEqual([{ path: "Core.mmd", name: "Core", steps: ["Implementation 1"] }]);
  });

  it("only suggests a runbook that targets a document included in part", () => {
    const doc = withLinkRows(addSiteLinks(emptySite("Lab"), ["WAN.circuits.json"]), "WAN.circuits.json", choice({ match: ["Lab A"] }));
    const entry: LoadedLink = { link: doc.links[0]!, kind: "circuits", status: "ok", content: { kind: "circuits", document: sharedInventory() } };
    const change = runbook("Cutover", "WAN.circuits.json");
    expect(sitePage(doc, [entry], { runbooks: [{ path: "Cutover.runbook.json", document: change }] }).changes).toEqual([]);
    const library = [
      { path: "Cutover.runbook.json", kind: "runbooks" as const, name: "Cutover", references: ["WAN.circuits.json"], upcoming: true },
      { path: "Lab B.mmd", kind: "diagrams" as const, name: "Lab B", references: ["WAN.circuits.json"] },
    ];
    expect(siteSuggestions([entry], library)).toEqual([
      { path: "Cutover.runbook.json", kind: "runbooks", name: "Cutover", reasons: ["has a step that targets Carriers, which is included in part"] },
    ]);
  });

  it("suggests connected documents with the reason, and names links that leave the package", () => {
    const source = "---\nnerdgram:\n  ipPlans:\n    - Plan.ipplan.json\n---\nflowchart LR\n  A --> B\n  click A \"Edge.mmd\"\n";
    const entries = [diagram("Core.mmd", source)];
    const library = [
      { path: "Core.mmd", kind: "diagrams" as const, name: "Core", references: [] },
      { path: "Edge.mmd", kind: "diagrams" as const, name: "Edge", references: ["Core.mmd"] },
      { path: "Plan.ipplan.json", kind: "ipplans" as const, name: "Plan", references: [] },
      { path: "Unrelated.mmd", kind: "diagrams" as const, name: "Unrelated", references: ["Edge.mmd"] },
    ];
    expect(siteSuggestions(entries, library).map((item) => [item.path, item.reasons])).toEqual([
      ["Edge.mmd", ["linked from Core", "links Core"]],
      ["Plan.ipplan.json", ["linked from Core"]],
    ]);
    expect(linksOutside(entries)).toEqual([{ from: "Core.mmd", name: "Core", to: ["Plan.ipplan.json", "Edge.mmd"] }]);
  });

  it("does not name another site's rack elevations that a shared plan links", () => {
    const plan = sharedPlan();
    const entry: LoadedLink = { link: { path: "Plan.ipplan.json", rows: choice({ match: ["Lab A"] }) }, kind: "ipplans", status: "ok", content: { kind: "ipplans", document: plan } };
    expect(linksOutside([entry])).toEqual([]);
  });
});

describe("site archive", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const files = [
    { path: "Lab/index.html", bytes: bytes("<p>Lab</p>"), mtimeMs: Date.UTC(2020, 0, 2) },
    { path: "Lab/documents/Réseau 東京.mmd", bytes: bytes("flowchart LR\n  A\n".repeat(200)), mtimeMs: Date.UTC(2020, 0, 2) },
    { path: `Lab/documents/${"Long folder name/".repeat(9)}Core.png`, bytes: new Uint8Array([1, 2, 3]), mtimeMs: 0 },
    { path: "Lab/empty.csv", bytes: new Uint8Array(0), mtimeMs: Date.UTC(2020, 0, 2) },
  ];
  const joined = (parts: Uint8Array[]) => Buffer.concat(parts);

  /** Every file under a folder with its bytes, as an extracting tool left them. */
  function tree(root: string): [string, string][] {
    return readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry): [string, string] => {
        const file = path.join(entry.parentPath, entry.name);
        return [path.relative(root, file), readFileSync(file, "base64")];
      })
      .sort(([a], [b]) => (a < b ? -1 : 1));
  }

  it("writes the same files to .zip and .tar.gz, and the system's tar reads them", async () => {
    const wanted = files.map((file): [string, string] => [file.path, Buffer.from(file.bytes).toString("base64")]).sort(([a], [b]) => (a < b ? -1 : 1));
    const zip = joined(await zipArchive(files));
    const unzipped = readZip(zip);
    expect(unzipped.map((entry): [string, string] => [entry.name, Buffer.from(entry.bytes).toString("base64")]).sort(([a], [b]) => (a < b ? -1 : 1))).toEqual(wanted);
    const root = mkdtempSync(path.join(os.tmpdir(), "nerdgram-site-"));
    try {
      const tar = joined(await tarGzArchive(files));
      expect(gunzipSync(tar).length % 512).toBe(0);
      writeFileSync(path.join(root, "site.tar.gz"), tar);
      execFileSync("tar", ["-xzf", "site.tar.gz"], { cwd: root });
      rmSync(path.join(root, "site.tar.gz"));
      expect(tree(root)).toEqual(wanted);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("makes names every system accepts, and keeps two that differ only in case apart", () => {
    expect(safeSegment("CON")).toBe("_CON");
    expect(safeSegment("nul.mmd")).toBe("_nul.mmd");
    expect(safeSegment("a:b?*|.")).toBe("a-b---");
    expect(safeSegment("..")).toBe("file");
    expect(archiveStem("  ")).toBe("Site package");
    expect(archiveStem("東".repeat(100)).length).toBeLessThan(30);
    const names = archiveNames();
    expect(names.take("documents/Core.mmd", ".mmd")).toBe("documents/Core.mmd");
    expect(names.take("documents/core.MMD", ".mmd")).toBe("documents/core (2).MMD");
    expect(names.take("documents/Row.racks.json", ".racks.json")).toBe("documents/Row.racks.json");
    expect(names.take("documents/row.racks.json", ".racks.json")).toBe("documents/row (2).racks.json");
    // A file cannot take the name of a folder that holds another one.
    expect(names.take("documents", "")).toBe("documents (2)");
    expect(names.take("../../escape.mmd", ".mmd")).toBe("file/file/escape.mmd");
  });
});
