import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, type CableMapDocument } from "../src/cableMap/model.js";
import { isoDay } from "../src/circuits/grid.js";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { clearDiagramLintCache, diagramLintLinkedCount, diagramLintParsedCount, resetDiagramLintCounters } from "../src/diagramLintCache.js";
import { tagTokenSpans } from "../src/diagramLayers.js";
import { blankRow, emptyIpPlan, type IpPlanDocument } from "../src/ipplans/model.js";
import { linkedDataDiagnostics, linkedUse, type LinkedDocSet } from "../src/linkedDataLint.js";
import { readLinkedDoc } from "../src/linkedDocLoader.js";
import { createLocalBackend } from "../src/mcp/localBackend.js";
import { lintDiagramSource } from "../src/mermaidSyntax.js";
import { createRateLimiter } from "../src/renderDiagram.js";
import { createToolDocument, putToolDocument, trashToolDocument } from "../src/toolDocuments.js";
import { WARNINGS_MUTED_LINE } from "../src/warningMute.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const TODAY = isoDay("2026-12-18") ?? 0;

/** Synthetic cable map. IDs are made up. */
function cableMap(): CableMapDocument {
  const doc = emptyCableMap("Lab cables");
  doc.runs = [{ ...blankRun("r1"), label: "PATCH-7", media: "Cat6A", length: "3 m" }];
  doc.trunks = [{ id: "t1", label: "TRUNK-A", media: "OM4", connector: "LC", strands: 24, sourcePanel: "", destinationPanel: "", length: "120 m" }];
  return doc;
}

/** Synthetic inventory. Carriers and IDs are made up. */
function inventory(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Lab circuits");
  doc.circuits = [
    { ...blankCircuit("c1"), circuitId: "EXA-100", carrier: "Example Fiber", contractEnd: "2028-06-30" },
    { ...blankCircuit("c2"), circuitId: "EXA-200", carrier: "Example Fiber", contractEnd: "2027-01-15" },
    { ...blankCircuit("c3"), circuitId: "EXA-300", carrier: "Sample Net", contractEnd: "2026-11-30" },
  ];
  return doc;
}

/** Synthetic plan with VLAN 10 and 10.20.10.0/24. */
function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab plan");
  doc.vlans = [{ ...blankRow("vlans", "v1"), vlanId: "10", name: "Users" }] as IpPlanDocument["vlans"];
  doc.subnets = [{ ...blankRow("subnets", "s1"), prefix: "10.20.10.0/24", name: "Users" }] as IpPlanDocument["subnets"];
  return doc;
}

const SOURCE = [
  "---",
  "nerdgram:",
  "  ipPlans:",
  "    - Lab.ipplan.json",
  "  cableMaps:",
  "    - Lab.cablemap.json",
  "    - Gone.cablemap.json",
  "  circuitInventories:",
  "    - Lab.circuits.json",
  "---",
  "flowchart LR",
  "  A[Core] --> B[Edge]",
  "  B --> C[WAN]",
  "  %% nerdgram:tag A vlan:10,30 subnet:10.20.10.0/24 subnet:10.9.0.0/24",
  "  %% nerdgram:tag A>B cable:TRUNK-A cable:NOPE-1",
  "  %% nerdgram:tag B>C circuit:EXA-100 circuit:EXA-200 circuit:EXA-300 circuit:EXA-999",
  "",
].join("\n");

function docSet(): LinkedDocSet {
  return {
    ipPlans: [{ path: "Lab.ipplan.json", status: "ready", document: plan() }],
    cableMaps: [
      { path: "Lab.cablemap.json", status: "ready", document: cableMap() },
      { path: "Gone.cablemap.json", status: "missing" },
    ],
    circuitInventories: [{ path: "Lab.circuits.json", status: "ready", document: inventory() }],
  };
}

describe("linked-data checks", () => {
  it("reports each rule once, on the line that carries the value", () => {
    const found = linkedDataDiagnostics(linkedUse(SOURCE), docSet(), { today: TODAY });
    const brief = found.map((item) => [item.ruleId, item.line, item.message]);
    expect(brief).toEqual([
      ["linked-missing-document", 7, "The linked cable map Gone.cablemap.json is not in this library."],
      ["linked-unknown-vlan", 14, "VLAN 30 is not in a linked IP plan."],
      ["linked-unknown-subnet", 14, "Subnet 10.9.0.0/24 is not in a linked IP plan."],
      ["linked-unknown-cable", 15, "Cable NOPE-1 is not in a linked cable map."],
      ["linked-circuit-term", 16, "Circuit EXA-200: the term ends 2027-01-15, in 28 days."],
      ["linked-circuit-term", 16, "Circuit EXA-300: the term ended 2026-11-30."],
      ["linked-unknown-circuit", 16, "Circuit EXA-999 is not in a linked circuit inventory."],
    ]);
    expect(found.every((item) => item.severity === "warning")).toBe(true);
    const cable = found.find((item) => item.ruleId === "linked-unknown-cable");
    expect(SOURCE.slice(cable?.from, cable?.to)).toBe("cable:NOPE-1");
    expect(cable?.column).toBe(SOURCE.split("\n")[14]!.indexOf("cable:NOPE-1") + 1);
  });

  it("skips a rule that is switched off", () => {
    const found = linkedDataDiagnostics(linkedUse(SOURCE), docSet(), {
      today: TODAY,
      rules: { "linked-circuit-term": false, "linked-missing-document": false },
    });
    expect(found.map((item) => item.ruleId)).not.toContain("linked-circuit-term");
    expect(found.map((item) => item.ruleId)).not.toContain("linked-missing-document");
    expect(found.map((item) => item.ruleId)).toContain("linked-unknown-cable");
  });

  it("waits for a document that could not be read, and checks nothing when nothing is linked", () => {
    const waiting = { ...docSet(), cableMaps: [{ path: "Lab.cablemap.json", status: "loading" as const }] };
    const found = linkedDataDiagnostics(linkedUse(SOURCE), waiting, { today: TODAY });
    expect(found.map((item) => item.ruleId)).not.toContain("linked-unknown-cable");
    expect(found.map((item) => item.ruleId)).toContain("linked-unknown-circuit");

    const plain = "flowchart LR\n  A --> B\n  %% nerdgram:tag A vlan:99\n  %% nerdgram:tag A>B cable:X\n";
    expect(linkedDataDiagnostics(linkedUse(plain), { ipPlans: [], cableMaps: [], circuitInventories: [] })).toEqual([]);
  });

  it("finds tag token spans with CRLF line endings", () => {
    const source = "flowchart LR\r\n  A --> B\r\n  %% nerdgram:tag A>B  cable:ONE   l1 \r\n";
    const spans = tagTokenSpans(source);
    expect(spans.map((span) => [span.tag, span.line, source.slice(span.from, span.to)])).toEqual([
      ["cable:ONE", 3, "cable:ONE"],
      ["l1", 3, "l1"],
    ]);
  });
});

describe("linked-data checks in the library", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    clearDiagramLintCache();
    resetDiagramLintCounters();
    cleanup = (await makeTempDataDir()).cleanup;
    await createToolDocument({ path: "Lab.ipplan.json", document: plan() });
    await createToolDocument({ path: "Lab.cablemap.json", document: cableMap() });
    await createToolDocument({ path: "Lab.circuits.json", document: inventory() });
  });

  afterEach(async () => {
    vi.useRealTimers();
    clearDiagramLintCache();
    await cleanup();
  });

  function server() {
    return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
  }

  async function rulesOf(app: ReturnType<typeof server>, filePath = "Linked.mmd"): Promise<string[]> {
    const res = await request(app).get("/api/diagram-lint").set("Host", HOST);
    expect(res.status).toBe(200);
    const row = (res.body.diagrams as { path: string; diagnostics: { ruleId: string }[] }[]).find((item) => item.path === filePath);
    return (row?.diagnostics ?? []).map((item) => item.ruleId);
  }

  async function warningsOf(app: ReturnType<typeof server>, filePath = "Linked.mmd"): Promise<number> {
    const res = await request(app).get("/api/diagram-lint/summary").set("Host", HOST);
    expect(res.status).toBe(200);
    const row = (res.body.diagrams as { path: string; warnings: number }[]).find((item) => item.path === filePath);
    return row?.warnings ?? 0;
  }

  it("lists linked findings in Diagram health and the summary counts them", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    const app = server();
    await request(app).put("/api/file").set("Host", HOST).send({ path: "Linked.mmd", content: SOURCE });
    const rules = await rulesOf(app);
    expect(rules.filter((id) => id.startsWith("linked-")).sort()).toEqual([
      "linked-circuit-term",
      "linked-circuit-term",
      "linked-missing-document",
      "linked-unknown-cable",
      "linked-unknown-circuit",
      "linked-unknown-subnet",
      "linked-unknown-vlan",
    ]);
    expect(await warningsOf(app)).toBe(7);
  });

  it("checks a diagram again when a linked document is saved or trashed, without parsing the diagram", async () => {
    const app = server();
    await request(app).put("/api/file").set("Host", HOST).send({ path: "Linked.mmd", content: SOURCE });
    expect(await rulesOf(app)).toContain("linked-unknown-cable");
    const before = await warningsOf(app);
    const parsed = diagramLintParsedCount();
    const evaluated = diagramLintLinkedCount();

    const map = cableMap();
    map.runs.push({ ...blankRun("r9"), label: "NOPE-1" });
    await putToolDocument({ path: "Lab.cablemap.json", document: map, force: true });
    expect(await warningsOf(app)).toBe(before - 1);
    expect(diagramLintParsedCount()).toBe(parsed);
    expect(diagramLintLinkedCount()).toBe(evaluated + 1);

    // A summary read with nothing changed does not work the findings out again.
    expect(await warningsOf(app)).toBe(before - 1);
    expect(diagramLintLinkedCount()).toBe(evaluated + 1);

    await trashToolDocument("Lab.circuits.json");
    const rules = await rulesOf(app);
    expect(rules).not.toContain("linked-unknown-circuit");
    expect(rules).not.toContain("linked-circuit-term");
    expect(rules.filter((id) => id === "linked-missing-document")).toHaveLength(2);
    expect(diagramLintParsedCount()).toBe(parsed);
  });

  it("moves a circuit term warning on when the day changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 1, 12));
    const app = server();
    const source = SOURCE.replace("circuit:EXA-200 circuit:EXA-300 circuit:EXA-999", "circuit:EXA-200");
    await request(app).put("/api/file").set("Host", HOST).send({ path: "Linked.mmd", content: source });
    expect(await rulesOf(app)).not.toContain("linked-circuit-term");
    const before = await warningsOf(app);
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    expect(await warningsOf(app)).toBe(before + 1);
  });

  it("drops linked findings from a diagram that mutes warnings", async () => {
    const app = server();
    const muted = SOURCE.replace("flowchart LR", `${WARNINGS_MUTED_LINE}\nflowchart LR`);
    await request(app).put("/api/file").set("Host", HOST).send({ path: "Linked.mmd", content: muted });
    expect(await rulesOf(app)).toEqual([]);
    expect(await warningsOf(app)).toBe(0);
    expect(await lintDiagramSource(muted, { linkedDocs: readLinkedDoc })).toEqual([]);
  });

  it("reports linked findings from POST /api/lint, /api/v1/lint, and the MCP lint tool", async () => {
    const app = server();
    const lint = await request(app).post("/api/lint").set("Host", HOST).send({ source: SOURCE });
    expect(lint.status).toBe(200);
    expect((lint.body.diagnostics as { ruleId: string }[]).map((item) => item.ruleId)).toContain("linked-unknown-vlan");

    await request(app).put("/api/file").set("Host", HOST).send({ path: "Linked.mmd", content: SOURCE });
    const created = await request(app).post("/api/tokens").set("Host", HOST).send({ name: "ci", scope: "read" });
    const token = created.body.token as string;
    const one = await request(app).get("/api/v1/lint").query({ path: "Linked.mmd" }).set("Host", HOST).set("Authorization", `Bearer ${token}`);
    expect(one.status).toBe(200);
    expect((one.body.diagnostics as { ruleId: string }[]).map((item) => item.ruleId)).toContain("linked-unknown-cable");

    const backend = createLocalBackend({ tokenId: "linked", limiter: createRateLimiter() });
    const viaMcp = (await backend.lint({ path: "Linked.mmd" })) as { diagnostics: { ruleId: string }[] };
    expect(viaMcp.diagnostics.map((item) => item.ruleId)).toContain("linked-unknown-subnet");
  });
});
