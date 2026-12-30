import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { buildOpenApiSpec, TOOL_OPERATIONS } from "../src/openapi.js";
import { CABLE_TEMPLATES } from "../src/cableMap/templates.js";
import { CIRCUIT_TEMPLATES } from "../src/circuits/templates.js";
import { RUNBOOK_TEMPLATES } from "../src/runbooks/templates.js";
import { RACKS_TEMPLATES } from "../src/racks/templates.js";
import { emptySite } from "../src/sites/model.js";
import { IPPLAN_TEMPLATES, ipPlanTemplateById } from "../src/ipplans/templates.js";
import { TOOL_KINDS, toolKindExtension, type ToolKind } from "../src/toolKinds.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";

/** Site packages have no templates and no CSV import. */
type TemplateKind = Exclude<ToolKind, "sites">;
const FIRST_TEMPLATE: Record<TemplateKind, string> = {
  cablemaps: CABLE_TEMPLATES[0]!.id,
  circuits: CIRCUIT_TEMPLATES[0]!.id,
  runbooks: RUNBOOK_TEMPLATES[0]!.id,
  racks: RACKS_TEMPLATES[0]!.id,
  ipplans: IPPLAN_TEMPLATES[0]!.id,
};

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

async function issueToken(server: ReturnType<typeof app>, scope: "read" | "read-write"): Promise<string> {
  const created = await request(server).post("/api/tokens").set("Host", HOST).set("Content-Type", "application/json").send({ name: scope, scope });
  expect(created.status).toBe(201);
  return created.body.token as string;
}

describe("tool documents in /api/v1", () => {
  let dir = "";
  let cleanup = async () => {};
  let server: ReturnType<typeof app>;
  let writer = "";
  let reader = "";

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    server = app();
    writer = await issueToken(server, "read-write");
    reader = await issueToken(server, "read");
  });

  afterEach(async () => {
    await cleanup();
  });

  function as(token: string) {
    const auth = (call: request.Test) => call.set("Host", HOST).set("Authorization", `Bearer ${token}`);
    return {
      get: (url: string, query: Record<string, string> = {}) => auth(request(server).get(url).query(query)),
      post: (url: string, body: unknown) => auth(request(server).post(url)).set("Content-Type", "application/json").send(body as object),
      put: (url: string, body: unknown) => auth(request(server).put(url)).set("Content-Type", "application/json").send(body as object),
      delete: (url: string, query: Record<string, string>) => auth(request(server).delete(url).query(query)),
    };
  }

  it.each(TOOL_KINDS)("creates, lists, reads, checks, exports, replaces, and trashes %s", async (kind) => {
    const api = as(writer);
    const filePath = `Lab/North${toolKindExtension(kind)}`;

    const templates = await api.get(`/api/v1/${kind}/templates`);
    if (kind === "sites") {
      expect(templates.status).toBe(404);
      expect((await api.post("/api/v1/sites", { path: filePath, template: "any" })).status).toBe(404);
      expect((await api.post("/api/v1/sites/import", { path: filePath, text: "Path\nA.mmd\n" })).status).toBe(404);
    } else {
      expect(templates.status).toBe(200);
      expect(templates.body.templates.length).toBeGreaterThan(0);
      expect(templates.body.templates[0]).toMatchObject({ id: FIRST_TEMPLATE[kind], source: "builtin" });
    }

    const content = kind === "sites" ? { document: { ...emptySite("North"), links: [{ path: "Lab/WAN.mmd" }] } } : { template: FIRST_TEMPLATE[kind] };
    const created = await api.post(`/api/v1/${kind}`, { path: filePath, ...content });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body).toMatchObject({ kind, path: filePath });
    expect(typeof created.body.hash).toBe("string");

    const again = await api.post(`/api/v1/${kind}`, { path: filePath, ...content });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("exists");

    const listed = await as(reader).get(`/api/v1/${kind}`);
    expect(listed.status).toBe(200);
    expect(listed.body.kind).toBe(kind);
    expect(listed.body.documents).toHaveLength(1);
    expect(listed.body.documents[0]).toMatchObject({ kind, path: filePath, name: "North" });
    expect(listed.body.documents[0].preview).toBeUndefined();
    expect((await as(reader).get(`/api/v1/${kind}`, { q: "north" })).body.documents).toHaveLength(1);
    expect((await as(reader).get(`/api/v1/${kind}`, { q: "no such text anywhere" })).body.documents).toHaveLength(0);
    expect((await as(reader).get(`/api/v1/${kind}`, { folder: "Lab" })).body.documents).toHaveLength(1);
    expect((await as(reader).get(`/api/v1/${kind}`, { folder: "Elsewhere" })).body.documents).toHaveLength(0);
    const paged = await as(reader).get(`/api/v1/${kind}`, { limit: "1" });
    expect(paged.body).toMatchObject({ total: 1, nextCursor: null });

    const read = await as(reader).get(`/api/v1/${kind}/content`, { path: filePath });
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ kind, path: filePath, hash: created.body.hash });
    expect(read.body.document.name).toBe("North");

    const checked = await as(reader).get(`/api/v1/${kind}/check`, { path: filePath });
    expect(checked.status).toBe(200);
    expect(Array.isArray(checked.body.warnings)).toBe(true);

    const csv = await as(reader).get(`/api/v1/${kind}/csv`, { path: filePath });
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.text.split("\n").length).toBeGreaterThan(1);

    const renamed = { ...read.body.document, name: "North hall" };
    const stale = await api.put(`/api/v1/${kind}`, { path: filePath, document: renamed, expectedHash: "0".repeat(64) });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("conflict");
    const blind = await api.put(`/api/v1/${kind}`, { path: filePath, document: renamed });
    expect(blind.status).toBe(409);
    expect(blind.body.code).toBe("exists");
    const updated = await api.put(`/api/v1/${kind}`, { path: filePath, document: renamed, expectedHash: read.body.hash });
    expect(updated.status, JSON.stringify(updated.body)).toBe(200);
    expect(updated.body.hash).not.toBe(read.body.hash);
    const reread = await as(reader).get(`/api/v1/${kind}/content`, { path: filePath });
    expect(reread.body.document.name).toBe("North hall");

    const history = await as(reader).get("/api/v1/history", { path: filePath });
    expect(history.status).toBe(200);
    expect(history.body.revisions.length).toBeGreaterThan(0);
    const oldest = history.body.revisions[history.body.revisions.length - 1].id;
    const diff = await as(reader).get("/api/v1/history/diff", { path: filePath, from: oldest });
    expect(diff.status, JSON.stringify(diff.body)).toBe(200);
    const baseline = await api.post("/api/v1/history/baseline", { path: filePath, name: "Before cutover" });
    expect(baseline.status, JSON.stringify(baseline.body)).toBe(201);
    expect(baseline.body.name).toBe("Before cutover");
    const unchanged = await as(reader).get(`/api/v1/${kind}/content`, { path: filePath });
    expect(unchanged.body.hash).toBe(reread.body.hash);

    const denied = await as(reader).put(`/api/v1/${kind}`, { path: filePath, document: renamed, force: true });
    expect(denied.status).toBe(403);

    const trashed = await api.delete(`/api/v1/${kind}`, { path: filePath });
    expect(trashed.status).toBe(200);
    expect(trashed.body).toMatchObject({ kind, path: filePath, trashed: true });
    await expect(fs.stat(path.join(dir, filePath))).rejects.toThrow();
    expect((await as(reader).get(`/api/v1/${kind}/content`, { path: filePath })).status).toBe(404);
  });

  it("refuses a path with the wrong extension, an unknown template, and both document and template", async () => {
    const api = as(writer);
    const wrong = await as(reader).get("/api/v1/racks/content", { path: "Lab/North.ipplan.json" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toContain(".racks.json");
    const diagram = await api.post("/api/v1/runbooks", { path: "Lab/North.mmd", document: {} });
    expect(diagram.status).toBe(400);
    const unknown = await api.post("/api/v1/runbooks", { path: "Lab/Plan.runbook.json", template: "not-a-template" });
    expect(unknown.status).toBe(404);
    const both = await api.post("/api/v1/runbooks", { path: "Lab/Plan.runbook.json", template: FIRST_TEMPLATE.runbooks, document: {} });
    expect(both.status).toBe(400);
    const escaped = await api.post("/api/v1/circuits", { path: "../Outside.circuits.json", template: FIRST_TEMPLATE.circuits });
    expect(escaped.status).toBe(400);
  });

  it("creates from a posted document and keeps a name that was set", async () => {
    const api = as(writer);
    const plan = ipPlanTemplateById(FIRST_TEMPLATE.ipplans)!;
    const created = await api.post("/api/v1/ipplans", { path: "Plans/Site.ipplan.json", document: plan, name: "Site A" });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const read = await as(reader).get("/api/v1/ipplans/content", { path: "Plans/Site.ipplan.json" });
    expect(read.body.document.name).toBe("Site A");
    expect(read.body.document.vlans.length).toBe(plan.vlans.length);
  });

  it("imports CSV with each tool's importer", async () => {
    const api = as(writer);
    const circuits = await api.post("/api/v1/circuits/import", {
      path: "WAN.circuits.json",
      text: "Circuit ID,Carrier,Bandwidth,Colour\nCKT-1,Example Telecom,1 Gbps,blue\nCKT-2,Sample Fiber Co,500 Mbps,red\n",
    });
    expect(circuits.status, JSON.stringify(circuits.body)).toBe(201);
    expect(circuits.body.ignored).toEqual(["Colour"]);
    const read = await as(reader).get("/api/v1/circuits/content", { path: "WAN.circuits.json" });
    expect(read.body.document.name).toBe("WAN");
    expect(read.body.document.circuits.map((row: { circuitId: string }) => row.circuitId)).toEqual(["CKT-1", "CKT-2"]);
    const repeat = await api.post("/api/v1/circuits/import", { path: "WAN.circuits.json", text: "Circuit ID\nCKT-3\n" });
    expect(repeat.status).toBe(409);
    const replaced = await api.post("/api/v1/circuits/import", { path: "WAN.circuits.json", text: "Circuit ID\nCKT-3\n", force: true });
    expect(replaced.status).toBe(201);

    const exported = await as(reader).get("/api/v1/circuits/csv", { path: "WAN.circuits.json" });
    const roundTrip = await api.post("/api/v1/circuits/import", { path: "Copy.circuits.json", text: exported.text });
    expect(roundTrip.status).toBe(201);
    expect((await as(reader).get("/api/v1/circuits/content", { path: "Copy.circuits.json" })).body.document.circuits).toHaveLength(1);

    const cables = await api.post("/api/v1/cablemaps/import", {
      path: "Riser.cablemap.json",
      text: "Cable ID,Source panel,Source port,Destination panel,Destination port\nC-1,FPP1,1,FPP2,1\n",
    });
    expect(cables.status, JSON.stringify(cables.body)).toBe(201);
    expect((await as(reader).get("/api/v1/cablemaps/content", { path: "Riser.cablemap.json" })).body.document.runs).toHaveLength(1);
    const badFormat = await api.post("/api/v1/cablemaps/import", { path: "X.cablemap.json", text: "a,b\n1,2\n", format: "xml" });
    expect(badFormat.status).toBe(400);
    const misplaced = await api.post("/api/v1/runbooks/import", { path: "X.runbook.json", text: "Step\nOne\n", format: "csv" });
    expect(misplaced.status).toBe(400);

    const overlapping = "Prefix,Name\n10.20.0.0/16,Site\n10.20.10.0/24,Users\n";
    const refused = await api.post("/api/v1/ipplans/import", { path: "Lab.ipplan.json", text: overlapping });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("overlap");
    await expect(fs.stat(path.join(dir, "Lab.ipplan.json"))).rejects.toThrow();
    const approved = await api.post("/api/v1/ipplans/import", { path: "Lab.ipplan.json", text: overlapping, overlapNote: "Users sits inside the site block" });
    expect(approved.status, JSON.stringify(approved.body)).toBe(201);
    const plan = await as(reader).get("/api/v1/ipplans/content", { path: "Lab.ipplan.json" });
    expect(plan.body.document.overlapApprovals).toHaveLength(1);
    expect(plan.body.document.overlapApprovals[0].note).toBe("Users sits inside the site block");
  });

  it("draws a rack elevation, traces a cable, and reports and retags IP plan use", async () => {
    const api = as(writer);
    await api.post("/api/v1/racks", { path: "Hall.racks.json", template: FIRST_TEMPLATE.racks });
    const svg = await as(reader).get("/api/v1/racks/elevation", { path: "Hall.racks.json", face: "both", background: "#0A1b2C" });
    expect(svg.status).toBe(200);
    expect(svg.headers["content-type"]).toContain("image/svg+xml");
    expect(svg.headers["content-security-policy"]).toBe("default-src 'none'; style-src 'unsafe-inline'");
    expect(svg.headers["x-content-type-options"]).toBe("nosniff");
    const svgText = svg.text || String(svg.body);
    expect(svgText).toContain("<svg");
    expect(svgText).toContain("Hall");
    expect(svgText).toContain("#0a1b2c");
    expect((await as(reader).get("/api/v1/racks/elevation", { path: "Hall.racks.json", face: "side" })).status).toBe(400);
    expect((await as(reader).get("/api/v1/racks/elevation", { path: "Hall.racks.json", background: "red;" })).status).toBe(400);
    for (const background of ['#fff"><script>alert(1)</script>', "#12345", "#ffffff;", "fff"]) {
      const refused = await as(reader).get("/api/v1/racks/elevation", { path: "Hall.racks.json", background });
      expect(refused.status, background).toBe(400);
      expect(JSON.stringify(refused.body)).not.toContain("<script");
    }

    await api.post("/api/v1/cablemaps", { path: "Campus.cablemap.json", template: FIRST_TEMPLATE.cablemaps });
    const cables = await as(reader).get("/api/v1/cablemaps/content", { path: "Campus.cablemap.json" });
    const first = cables.body.document.runs[0] as { label: string };
    const trace = await as(reader).get("/api/v1/cablemaps/trace", { path: "Campus.cablemap.json", cable: first.label });
    expect(trace.status).toBe(200);
    expect(trace.body.steps.length).toBeGreaterThan(0);
    expect((await as(reader).get("/api/v1/cablemaps/trace", { path: "Campus.cablemap.json" })).status).toBe(400);
    expect(Object.keys(trace.body).sort()).toEqual(["cable", "kind", "path", "steps", "warning"]);
    expect((await as(reader).get("/api/v1/cablemaps/trace", { path: "Campus.cablemap.json", cable: "No such cable", strand: "1" })).status).toBe(404);
    for (const strand of ["", "abc", "1.5", "-1"]) {
      expect((await as(reader).get("/api/v1/cablemaps/trace", { path: "Campus.cablemap.json", cable: "Any", strand })).status, strand).toBe(400);
    }

    await api.post("/api/v1/ipplans", { path: "Lab.ipplan.json", template: FIRST_TEMPLATE.ipplans });
    const plan = (await as(reader).get("/api/v1/ipplans/content", { path: "Lab.ipplan.json" })).body.document as {
      vlans: { vlanId: string }[];
    };
    const vlan = plan.vlans[0]!.vlanId;
    const diagram = `---\nnerdgram:\n  layers: true\n  ipPlans:\n    - Lab.ipplan.json\n---\nflowchart LR\n  a --> b\n  %% nerdgram:tag a vlan:${vlan}\n`;
    expect((await api.put("/api/v1/diagrams", { path: "Net.mmd", content: diagram, force: true })).status).toBe(200);
    const usage = await as(reader).get("/api/v1/ipplans/usage", { path: "Lab.ipplan.json" });
    expect(usage.status).toBe(200);
    expect(usage.body.vlans).toEqual({ [vlan]: ["Net.mmd"] });
    const free = await as(reader).get("/api/v1/ipplans/next-free", { path: "Lab.ipplan.json", block: "198.51.100.0/24", length: "/26", count: "2" });
    expect(free.status, JSON.stringify(free.body)).toBe(200);
    expect(free.body.prefixes.map((item: { prefix: string }) => item.prefix)).toEqual(["198.51.100.0/26", "198.51.100.64/26"]);
    expect((await as(reader).get("/api/v1/ipplans/next-free", { path: "Lab.ipplan.json", block: "198.51.100.0/24", length: "16" })).status).toBe(400);
    expect((await as(reader).get("/api/v1/ipplans/next-free", { path: "Lab.ipplan.json", length: "24" })).status).toBe(400);
    const config = await as(reader).get("/api/v1/ipplans/config", { path: "Lab.ipplan.json", vendor: "ios", sections: "vlans,interfaces" });
    expect(config.status, JSON.stringify(config.body)).toBe(200);
    expect(config.body).toMatchObject({ path: "Lab.ipplan.json", vendor: "ios" });
    expect(config.body.text).toContain(`vlan ${vlan}\n`);
    expect(config.body.text).not.toContain("helper-address");
    expect(Array.isArray(config.body.notes)).toBe(true);
    expect((await as(reader).get("/api/v1/ipplans/config", { path: "Lab.ipplan.json", vendor: "nxos" })).status).toBe(400);
    expect((await as(reader).get("/api/v1/ipplans/config", { path: "Lab.ipplan.json", vendor: "ios", sections: "acl" })).status).toBe(400);
    const next = String(Number(vlan) + 1000);
    const denied = await as(reader).post("/api/v1/ipplans/retag", { path: "Lab.ipplan.json", changes: [{ kind: "vlan", from: vlan, to: next }] });
    expect(denied.status).toBe(403);
    const retagged = await api.post("/api/v1/ipplans/retag", { path: "Lab.ipplan.json", changes: [{ kind: "vlan", from: Number(vlan), to: Number(next) }] });
    expect(retagged.status, JSON.stringify(retagged.body)).toBe(200);
    expect(retagged.body.updated).toEqual(["Net.mmd"]);
    expect(await fs.readFile(path.join(dir, "Net.mmd"), "utf8")).toContain(`vlan:${next}`);
  });

  it("reports and retags cable and circuit IDs in linked diagrams", async () => {
    const api = as(writer);
    await api.post("/api/v1/cablemaps", { path: "Campus.cablemap.json", template: FIRST_TEMPLATE.cablemaps });
    const cable = ((await as(reader).get("/api/v1/cablemaps/content", { path: "Campus.cablemap.json" })).body.document.runs as { label: string }[])
      .map((run) => run.label)
      .find(Boolean)!;
    await api.post("/api/v1/circuits", { path: "Wan.circuits.json", template: FIRST_TEMPLATE.circuits });
    const circuit = ((await as(reader).get("/api/v1/circuits/content", { path: "Wan.circuits.json" })).body.document.circuits as { circuitId: string }[])
      .map((row) => row.circuitId)
      .find(Boolean)!;
    const encode = (value: string) => value.replace(/[%\s]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
    const diagram = `---\nnerdgram:\n  cableMaps:\n    - Campus.cablemap.json\n  circuitInventories:\n    - Wan.circuits.json\n---\nflowchart LR\n  a --> b\n  %% nerdgram:tag a>b cable:${encode(cable)} circuit:${encode(circuit)}\n`;
    expect((await api.put("/api/v1/diagrams", { path: "Links.mmd", content: diagram, force: true })).status).toBe(200);

    const cables = await as(reader).get("/api/v1/cablemaps/usage", { path: "Campus.cablemap.json" });
    expect(cables.status, JSON.stringify(cables.body)).toBe(200);
    expect(cables.body.ids).toEqual({ [cable]: ["Links.mmd"] });
    const circuits = await as(reader).get("/api/v1/circuits/usage", { path: "Wan.circuits.json" });
    expect(circuits.body.ids).toEqual({ [circuit]: ["Links.mmd"] });
    expect((await as(reader).get("/api/v1/circuits/usage", { path: "Campus.cablemap.json" })).status).toBe(400);

    expect((await as(reader).post("/api/v1/cablemaps/retag", { path: "Campus.cablemap.json", changes: [{ from: cable, to: "NEW-CABLE" }] })).status).toBe(403);
    expect((await api.post("/api/v1/cablemaps/retag", { path: "Campus.cablemap.json", changes: [] })).status).toBe(400);
    const cableRetag = await api.post("/api/v1/cablemaps/retag", { path: "Campus.cablemap.json", changes: [{ from: cable, to: "NEW-CABLE" }] });
    expect(cableRetag.body).toEqual({ updated: ["Links.mmd"], skippedLocked: [], skippedChanged: [] });
    const circuitRetag = await api.post("/api/v1/circuits/retag", { path: "Wan.circuits.json", changes: [{ from: circuit, to: "NEW-CIRCUIT" }] });
    expect(circuitRetag.body).toEqual({ updated: ["Links.mmd"], skippedLocked: [], skippedChanged: [] });
    expect(await fs.readFile(path.join(dir, "Links.mmd"), "utf8")).toContain("%% nerdgram:tag a>b cable:NEW-CABLE circuit:NEW-CIRCUIT");
  });

  it("respects an editor lock on a tool document", async () => {
    const api = as(writer);
    const created = await api.post("/api/v1/runbooks", { path: "Change.runbook.json", template: FIRST_TEMPLATE.runbooks });
    const locked = await request(server)
      .post("/api/lock")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ path: "Change.runbook.json", sessionId: "tab-other" });
    expect(locked.status).toBe(200);
    const read = await as(reader).get("/api/v1/runbooks/content", { path: "Change.runbook.json" });
    const blocked = await api.put("/api/v1/runbooks", { path: "Change.runbook.json", document: { ...read.body.document, name: "Other" }, expectedHash: created.body.hash });
    expect(blocked.status).toBe(423);
    expect((await api.delete("/api/v1/runbooks", { path: "Change.runbook.json" })).status).toBe(423);
  });

  it("describes every tool route in the OpenAPI document", () => {
    const spec = buildOpenApiSpec() as { paths: Record<string, Record<string, { operationId: string; responses: Record<string, { content?: Record<string, unknown> }>; requestBody?: unknown }>>; tags: { name: string }[] };
    const ids = new Set(Object.values(spec.paths).flatMap((methods) => Object.values(methods).map((operation) => operation.operationId)));
    for (const operationId of [...Object.keys(TOOL_OPERATIONS), "traceCableMap", "getRackElevationSvg", "getIpPlanUsage", "retagIpPlanDiagrams", "getCableMapUsage", "retagCableMapDiagrams", "getCircuitInventoryUsage", "retagCircuitInventoryDiagrams", "getRackDeviceUsage", "renameRackDevices"]) {
      expect(ids.has(operationId), operationId).toBe(true);
    }
    expect(spec.paths["/api/v1/runbooks/csv"]!.get!.responses["200"]!.content).toHaveProperty("text/csv");
    expect(spec.paths["/api/v1/racks/elevation"]!.get!.responses["200"]!.content).toHaveProperty("image/svg+xml");
    expect(spec.paths["/api/v1/ipplans"]!.post!.responses).toHaveProperty("201");
    expect(spec.paths["/api/v1/ipplans"]!.post!.requestBody).toBeTruthy();
    expect(spec.tags.map((tag) => tag.name)).toEqual(expect.arrayContaining(["Cable maps", "Circuit inventories", "Change runbooks", "Rack elevations", "IP and VLAN plans"]));
  });
});
