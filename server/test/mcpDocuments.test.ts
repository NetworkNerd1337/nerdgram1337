import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHttpBackend } from "../src/mcp/httpBackend.js";
import { createLocalBackend } from "../src/mcp/localBackend.js";
import type { McpBackend } from "../src/mcp/backend.js";
import { createRateLimiter } from "../src/renderDiagram.js";
import { CIRCUIT_TEMPLATES } from "../src/circuits/templates.js";
import { IPPLAN_TEMPLATES } from "../src/ipplans/templates.js";
import { RACKS_TEMPLATES } from "../src/racks/templates.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

async function listen(server: ReturnType<typeof app>): Promise<{ port: number; close: () => Promise<void> }> {
  const httpServer = http.createServer(server);
  await new Promise<void>((resolve) => {
    httpServer.listen(0, "127.0.0.1", () => resolve());
  });
  const address = httpServer.address();
  if (!address || typeof address === "string") throw new Error("no port");
  return {
    port: address.port,
    close: () =>
      new Promise((resolve) => {
        httpServer.closeAllConnections();
        httpServer.close(() => resolve());
      }),
  };
}

async function failure(promise: Promise<unknown>): Promise<{ status?: number; code?: string; message: string }> {
  try {
    await promise;
  } catch (err) {
    const record = err as { status?: number; code?: string; message: string };
    return { status: record.status, code: record.code, message: record.message };
  }
  throw new Error("expected a failure");
}

/** The same calls against the in-process backend (/mcp) and the /api/v1 proxy (nerdgram mcp). */
async function exercise(backend: McpBackend, dir: string): Promise<void> {
  const templates = (await backend.documentTemplates("circuits")) as { templates: { id: string; source: string }[] };
  expect(templates.templates[0]).toMatchObject({ id: CIRCUIT_TEMPLATES[0]!.id, source: "builtin" });

  const created = (await backend.documentCreate({ path: "WAN/Edge.circuits.json", template: CIRCUIT_TEMPLATES[0]!.id })) as { kind: string; hash: string };
  expect(created.kind).toBe("circuits");
  expect(await failure(backend.documentCreate({ path: "WAN/Edge.circuits.json", template: CIRCUIT_TEMPLATES[0]!.id }))).toMatchObject({ status: 409, code: "exists" });

  const listed = (await backend.documents({ kind: "circuits", folder: "WAN" })) as { documents: { path: string; preview?: string }[] };
  expect(listed.documents.map((item) => item.path)).toEqual(["WAN/Edge.circuits.json"]);
  expect(listed.documents[0]!.preview).toBeUndefined();

  const read = (await backend.documentGet("WAN/Edge.circuits.json")) as { hash: string; document: { name: string } };
  expect(read.document.name).toBe("Edge");
  expect(await failure(backend.documentPut({ path: "WAN/Edge.circuits.json", document: { ...read.document, name: "Stale" }, expectedHash: "0".repeat(64) }))).toMatchObject({ status: 409, code: "conflict" });
  await backend.documentPut({ path: "WAN/Edge.circuits.json", document: { ...read.document, name: "Edge B" }, expectedHash: read.hash });
  await backend.documentPut({ path: "WAN/Edge.circuits.json", document: { ...read.document, name: "Edge C" } });
  expect(((await backend.documentGet("WAN/Edge.circuits.json")) as { document: { name: string } }).document.name).toBe("Edge C");

  const checked = (await backend.documentCheck("WAN/Edge.circuits.json")) as { warnings: unknown[] };
  expect(Array.isArray(checked.warnings)).toBe(true);
  const csv = await backend.documentCsv("WAN/Edge.circuits.json");
  expect(csv.csv).toContain("Circuit ID");

  const imported = (await backend.documentImport({ path: "WAN/Copy.circuits.json", text: csv.csv })) as { ignored: string[] };
  expect(imported.ignored).toEqual([]);

  await backend.documentCreate({ path: "Hall.racks.json", template: RACKS_TEMPLATES[0]!.id });
  expect(await backend.rackElevation({ path: "Hall.racks.json", face: "rear" })).toContain("<svg");
  expect(await failure(backend.rackElevation({ path: "Hall.ipplan.json" }))).toMatchObject({ status: 400 });

  await backend.documentImport({ path: "Riser.cablemap.json", text: "Cable ID,Source panel,Destination panel\nC-9,FPP1,FPP2\n" });
  const trace = (await backend.cableTrace({ path: "Riser.cablemap.json", cable: "C-9" })) as { steps: unknown[] };
  expect(trace.steps.length).toBeGreaterThan(0);
  const riser = (await backend.documentGet("Riser.cablemap.json")) as { document: Record<string, unknown> };
  const trunks = [{ id: "t1", label: "Riser-A", media: "OS2", connector: "LC", strands: 12, sourcePanel: "FPP1", destinationPanel: "FPP2" }];
  await backend.documentPut({ path: "Riser.cablemap.json", document: { ...riser.document, trunks } });
  expect(await backend.cableTrace({ path: "Riser.cablemap.json", cable: "Riser-A", strand: 7 })).toMatchObject({ cableId: "t1", strand: 7, splices: 0, totalLoss: null, warning: null });
  expect(await failure(backend.cableTrace({ path: "Riser.cablemap.json", cable: "Riser-A", strand: 13 }))).toMatchObject({ status: 400 });

  await backend.documentCreate({ path: "Lab.ipplan.json", template: IPPLAN_TEMPLATES[0]!.id });
  const usage = (await backend.ipPlanUsage("Lab.ipplan.json")) as { diagrams: unknown[] };
  const free = (await backend.ipPlanNextFree({ path: "Lab.ipplan.json", block: "198.51.100.0/24", length: 25, count: 2 })) as { prefixes: { prefix: string }[] };
  expect(free.prefixes.map((item) => item.prefix)).toEqual(["198.51.100.0/25", "198.51.100.128/25"]);
  expect(await failure(backend.ipPlanNextFree({ path: "Lab.ipplan.json", block: "198.51.100.0/24", length: 8 }))).toMatchObject({ status: 400 });
  const config = (await backend.ipPlanConfig({ path: "Lab.ipplan.json", vendor: "junos", sections: ["vlans"] })) as { vendor: string; text: string; notes: string[] };
  expect(config.vendor).toBe("junos");
  expect(config.text).toContain("set vlans ");
  expect(config.text).not.toContain("set interfaces");
  expect(await failure(backend.ipPlanConfig({ path: "Lab.ipplan.json", vendor: "nxos" }))).toMatchObject({ status: 400 });
  expect(usage.diagrams).toEqual([]);
  const retag = (await backend.ipPlanRetag({ path: "Lab.ipplan.json", changes: [{ kind: "vlan", from: 10, to: 110 }] })) as { updated: string[] };
  expect(retag.updated).toEqual([]);

  expect(await failure(backend.documentGet("Notes.mmd"))).toMatchObject({ status: 400 });
  expect((await failure(backend.documentGet("../Outside.racks.json"))).message).toMatch(/escapes|invalid/i);
  expect(await fs.readdir(path.join(dir, "WAN"))).toEqual(expect.arrayContaining(["Edge.circuits.json", "Copy.circuits.json"]));
}

describe("MCP tool document backends", () => {
  let dir = "";
  let cleanup = async () => {};

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("works in process for /mcp", async () => {
    await exercise(createLocalBackend({ tokenId: "test", limiter: createRateLimiter({ limit: 30, windowMs: 60_000 }) }), dir);
  });

  it("works through /api/v1 for nerdgram mcp", async () => {
    const server = app();
    const created = await request(server).post("/api/tokens").set("Host", HOST).set("Content-Type", "application/json").send({ name: "proxy", scope: "read-write" });
    const running = await listen(server);
    try {
      await exercise(createHttpBackend({ base: `http://127.0.0.1:${running.port}`, token: created.body.token as string }), dir);
    } finally {
      await running.close();
    }
  });
});
