import { emptySite } from "../src/sites/model.js";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MCP_TOOL_CATALOG, READ_TOOL_NAMES, WRITE_TOOL_NAMES } from "../src/mcp/server.js";
import { closeRenderer } from "../src/renderDiagram.js";
import { makeTempDataDir } from "./helpers.js";
import { RACKS_TEMPLATES } from "../src/racks/templates.js";
import { IPPLAN_TEMPLATES } from "../src/ipplans/templates.js";

const HOST = "127.0.0.1:8787";
const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "flowchart LR\n  A[Core] --> B[Edge]\n";
const LABELED = "---\nnerdgram:\n  ipLabels: true\n---\nflowchart LR\n  A --> B\n  %% nerdgram:tag A vlan:10\n";
const LAYERED = "---\nnerdgram:\n  layers: true\n---\nflowchart LR\n  A --> B\n  A --> C\n  %% nerdgram:tag A l1 l2\n  %% nerdgram:tag B l1 l2\n  %% nerdgram:tag C l1\n  %% nerdgram:tag A>B#0 l1 l2\n  %% nerdgram:tag A>C#0 l1\n";

function app(extra: Parameters<typeof createApp>[0] = {}) {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    ...extra,
  });
}

async function issueToken(server: ReturnType<typeof app>, scope: "read" | "read-write") {
  const created = await request(server)
    .post("/api/tokens")
    .set("Host", HOST)
    .set("Content-Type", "application/json")
    .send({ name: scope, scope });
  expect(created.status).toBe(201);
  return created.body.token as string;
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

function textOf(result: { content?: { type: string; text?: string }[] }): string {
  const block = result.content?.find((item) => item.type === "text");
  return block?.text ?? "";
}

function childEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") env[key] = value;
  }
  return { ...env, ...extra };
}

describe("MCP server", () => {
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

  afterAll(async () => {
    await closeRenderer();
  });

  it("returns 401 without a token or with a bad one", async () => {
    const server = app();
    const missing = await request(server)
      .post("/mcp")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(missing.status).toBe(401);
    expect(missing.body.code).toBe("unauthorized");

    const bad = await request(server)
      .post("/mcp")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .set("Authorization", "Bearer ng_not_a_token")
      .send({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(bad.status).toBe(401);
  });

  it("rejects a LAN Host until it is allowed, then uses the same checks as the API", async () => {
    const closed = app();
    const tokenOnClosed = await issueToken(closed, "read-write");
    const blocked = await request(closed)
      .post("/mcp")
      .set("Host", "10.1.2.3:8787")
      .set("Content-Type", "application/json")
      .set("Authorization", `Bearer ${tokenOnClosed}`)
      .send(initializeBody(1));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe("Forbidden host");

    const server = app({
      bindHosts: ["0.0.0.0"],
      allowedHosts: ["10.1.2.3"],
      allowedOrigins: ["http://10.1.2.3:8787"],
    });
    const missing = await request(server)
      .post("/mcp")
      .set("Host", "10.1.2.3:8787")
      .set("Content-Type", "application/json")
      .send(initializeBody(1));
    expect(missing.status).toBe(401);
    expect(missing.body.code).toBe("unauthorized");

    const read = await issueToken(server, "read");
    const write = await issueToken(server, "read-write");
    // A loopback connection that names the LAN address came through a proxy, so it is not local.
    const proxied = await request(server)
      .post("/api/tokens")
      .set("Host", "10.1.2.3:8787")
      .set("Content-Type", "application/json")
      .send({ name: "revoke-me", scope: "read" });
    expect(proxied.status).toBe(403);
    const created = await request(server)
      .post("/api/tokens")
      .set("Content-Type", "application/json")
      .send({ name: "revoke-me", scope: "read" });
    expect(created.status).toBe(201);
    const revokedToken = created.body.token as string;
    const revoked = await request(server)
      .delete(`/api/tokens/${created.body.tokenMeta.id}`)
      .set("Content-Type", "application/json")
      .send({});
    expect(revoked.status).toBe(200);
    const dead = await request(server)
      .post("/mcp")
      .set("Host", "10.1.2.3:8787")
      .set("Content-Type", "application/json")
      .set("Authorization", `Bearer ${revokedToken}`)
      .send(initializeBody(1));
    expect(dead.status).toBe(401);

    const readSession = await openMcp(server, "10.1.2.3:8787", read);
    const readList = await mcpCall(server, "10.1.2.3:8787", read, readSession, "tools/list", {});
    const readNames = toolNames(readList.body);
    expect(readNames).toEqual([...READ_TOOL_NAMES].sort());
    const readOk = await mcpCall(server, "10.1.2.3:8787", read, readSession, "tools/call", {
      name: "nerdgram_list",
      arguments: { path: "" },
    });
    expect(toolIsError(readOk.body)).toBe(false);
    const refused = await mcpCall(server, "10.1.2.3:8787", read, readSession, "tools/call", {
      name: "nerdgram_mkdir",
      arguments: { path: "ShouldNotExist" },
    });
    expect(toolIsError(refused.body)).toBe(true);
    await expect(fs.access(path.join(dir, "ShouldNotExist"))).rejects.toThrow();

    const writeSession = await openMcp(server, "10.1.2.3:8787", write);
    const made = await mcpCall(server, "10.1.2.3:8787", write, writeSession, "tools/call", {
      name: "nerdgram_mkdir",
      arguments: { path: "LanFolder" },
    });
    expect(toolIsError(made.body)).toBe(false);
    await fs.access(path.join(dir, "LanFolder"));

    const other = await request(server)
      .post("/mcp")
      .set("Host", "10.9.9.9:8787")
      .set("Content-Type", "application/json")
      .set("Authorization", `Bearer ${write}`)
      .send(initializeBody(1));
    expect(other.status).toBe(403);
    expect(other.body.error).toBe("Forbidden host");

    const badOrigin = await request(server)
      .post("/mcp")
      .set("Host", "10.1.2.3:8787")
      .set("Origin", "http://evil.example")
      .set("Content-Type", "application/json")
      .set("Authorization", `Bearer ${write}`)
      .send(initializeBody(1));
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.error).toBe("Forbidden origin");

    const sameOrigin = await request(server)
      .post("/mcp")
      .set("Host", "10.1.2.3:8787")
      .set("Origin", "http://10.1.2.3:8787")
      .set("Content-Type", "application/json")
      .set("Authorization", `Bearer ${write}`)
      .send(initializeBody(9));
    expect(sameOrigin.status).not.toBe(403);
    const apiOrigin = await request(server)
      .post("/api/v1/diagrams")
      .set("Host", "10.1.2.3:8787")
      .set("Origin", "http://10.1.2.3:8787")
      .set("Content-Type", "application/json")
      .set("Authorization", `Bearer ${write}`)
      .send({ path: "Origin.mmd", content: SOURCE });
    expect(apiOrigin.status).toBe(201);
  });

  it("rejects a foreign Origin on GET /mcp", async () => {
    const server = app();
    const origin = await request(server)
      .get("/mcp")
      .set("Host", HOST)
      .set("Origin", "http://evil.example")
      .set("Accept", "application/json, text/event-stream");
    expect(origin.status).toBe(403);
    expect(origin.body.error).toBe("Forbidden origin");
  });

  it("lists tools by token scope and refuses a write from a read token", async () => {
    const server = app();
    const read = await issueToken(server, "read");
    const write = await issueToken(server, "read-write");
    const running = await listen(server);
    const readClient = new Client({ name: "read-scope", version: "1.0.0" });
    const writeClient = new Client({ name: "write-scope", version: "1.0.0" });
    try {
      await readClient.connect(httpTransport(running.port, read));
      await writeClient.connect(httpTransport(running.port, write));
      const readTools = (await readClient.listTools()).tools;
      const writeTools = (await writeClient.listTools()).tools;
      expect(readTools.map((tool) => tool.name).sort()).toEqual([...READ_TOOL_NAMES].sort());
      expect(writeTools.map((tool) => tool.name).sort()).toEqual(
        [...READ_TOOL_NAMES, ...WRITE_TOOL_NAMES].sort(),
      );
      expect(readTools.some((tool) => tool.name === "nerdgram_trash")).toBe(false);
      for (const tool of writeTools) {
        const spec = MCP_TOOL_CATALOG.find((item) => item.name === tool.name);
        expect(spec, tool.name).toBeTruthy();
        expect(tool.annotations?.readOnlyHint, tool.name).toBe(spec?.annotations.readOnlyHint);
        expect(tool.annotations?.destructiveHint, tool.name).toBe(spec?.annotations.destructiveHint);
      }
      const refused = await readClient.callTool({ name: "nerdgram_trash", arguments: { path: "Missing.mmd" } });
      expect(refused.isError).toBe(true);
      expect(JSON.parse(textOf(refused)).code).toBe("forbidden");
      const stillMissing = await request(server)
        .get("/api/v1/diagrams/content")
        .query({ path: "Missing.mmd" })
        .set("Host", HOST)
        .set("Authorization", `Bearer ${write}`);
      expect(stillMissing.status).toBe(404);
    } finally {
      await readClient.close().catch(() => undefined);
      await writeClient.close().catch(() => undefined);
      await running.close();
    }
  });

  it("round-trips initialize, tools, create, get, lint, svg, a stale put, and trash", async () => {
    const server = app();
    const token = await issueToken(server, "read-write");
    const running = await listen(server);
    const client = new Client({ name: "round-trip", version: "1.0.0" });
    try {
      await client.connect(httpTransport(running.port, token));
      const tools = await client.listTools();
      expect(tools.tools.length).toBe(MCP_TOOL_CATALOG.length);

      const listed = await client.callTool({ name: "nerdgram_list", arguments: {} });
      expect(listed.isError).not.toBe(true);
      expect(textOf(listed)).toContain("folders");

      const created = await client.callTool({
        name: "nerdgram_create",
        arguments: { path: "Mcp.mmd", content: SOURCE },
      });
      expect(created.isError).not.toBe(true);

      const got = await client.callTool({ name: "nerdgram_get", arguments: { path: "Mcp.mmd" } });
      expect(got.isError).not.toBe(true);
      const file = JSON.parse(textOf(got)) as { content: string; hash: string };
      expect(file.content).toContain("Core");
      expect(file.hash).toEqual(expect.any(String));

      await client.callTool({ name: "nerdgram_create", arguments: { path: "Labeled.mmd", content: LABELED } });
      const baked = await client.callTool({ name: "nerdgram_get", arguments: { path: "Labeled.mmd", bakeLabels: true } });
      expect(baked.isError).not.toBe(true);
      const bakedFile = JSON.parse(textOf(baked)) as { content: string; labels: string };
      expect(bakedFile.labels).toBe("baked");
      expect(bakedFile.content).toContain('A["A<br/>VLAN 10"]');
      expect(bakedFile.content).not.toContain("ipLabels");

      const lint = await client.callTool({ name: "nerdgram_lint", arguments: { path: "Mcp.mmd" } });
      expect(lint.isError).not.toBe(true);
      expect(textOf(lint)).toContain("diagnostics");

      const svg = await client.callTool({
        name: "nerdgram_render",
        arguments: { path: "Mcp.mmd", format: "svg" },
      });
      expect(svg.isError).not.toBe(true);
      expect(textOf(svg)).toContain("<svg");
      expect(textOf(svg)).not.toMatch(/"blob"/);

      const lensed = await client.callTool({ name: "nerdgram_render", arguments: { source: LAYERED, format: "svg", lens: "switching" } });
      expect(lensed.isError).not.toBe(true);
      expect(textOf(lensed)).toContain("Switching lens. Parts outside it are dimmed.");
      expect(textOf(lensed)).toContain('opacity=\\"0.22\\"');
      const missing = await client.callTool({ name: "nerdgram_render", arguments: { source: LAYERED, format: "svg", lens: "wan" } });
      expect(missing.isError).toBe(true);
      expect(textOf(missing)).toContain("No link has a circuit tag.");

      const conflict = await client.callTool({
        name: "nerdgram_put",
        arguments: { path: "Mcp.mmd", content: "flowchart LR\n  A --> C\n", expectedHash: "stale-hash" },
      });
      expect(conflict.isError).toBe(true);
      expect(textOf(conflict)).toContain("conflict");
      const unchanged = await fs.readFile(path.join(dir, "Mcp.mmd"), "utf8");
      expect(unchanged).toBe(SOURCE);

      const trashed = await client.callTool({ name: "nerdgram_trash", arguments: { path: "Mcp.mmd" } });
      expect(trashed.isError).not.toBe(true);
      expect(textOf(trashed)).toContain("trashed");
      await expect(fs.access(path.join(dir, "Mcp.mmd"))).rejects.toThrow();
    } finally {
      await client.close().catch(() => undefined);
      await running.close();
    }
  }, 60_000);

  it("returns a PNG path and not a base64 blob", async () => {
    const server = app();
    const token = await issueToken(server, "read");
    const running = await listen(server);
    const client = new Client({ name: "png", version: "1.0.0" });
    try {
      await client.connect(httpTransport(running.port, token));
      const diagramPath = `Picture-${Date.now()}.mmd`;
      const writer = new Client({ name: "png-write", version: "1.0.0" });
      await writer.connect(httpTransport(running.port, await issueToken(server, "read-write")));
      const created = await writer.callTool({
        name: "nerdgram_create",
        arguments: { path: diagramPath, content: SOURCE },
      });
      await writer.close().catch(() => undefined);
      if (created.isError) console.error("png fixture create", textOf(created));
      expect(created.isError, textOf(created)).not.toBe(true);
      const renderPng = async () => {
        try {
          return await client.callTool({
            name: "nerdgram_render",
            arguments: { path: diagramPath, format: "png" },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error("png render threw", message);
          return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
      };
      let rendered = await renderPng();
      for (let attempt = 1; rendered.isError && attempt <= 3; attempt += 1) {
        console.error("png render failed", attempt, textOf(rendered));
        await new Promise((resolve) => setTimeout(resolve, 400));
        rendered = await renderPng();
      }
      expect(rendered.isError, textOf(rendered)).not.toBe(true);
      const text = textOf(rendered);
      const png = JSON.parse(text) as { path: string };
      const filePath = png.path;
      const bytes = await fs.readFile(filePath);
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(text.includes(bytes.toString("base64"))).toBe(false);
      const link = rendered.content?.find((item) => item.type === "resource_link");
      expect(link && "uri" in link ? link.uri : "").toMatch(/^file:/);
      expect(rendered.content?.some((item) => item.type === "image")).toBe(false);
    } finally {
      await client.close().catch(() => undefined);
      await running.close();
    }
  }, 60_000);

  it("round-trips nerdgram mcp over stdio", async () => {
    const server = app();
    const token = await issueToken(server, "read-write");
    const running = await listen(server);
    const client = new Client({ name: "stdio", version: "1.0.0" });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "src/cli.ts", "mcp"],
      cwd: serverRoot,
      env: childEnv({
        NERDGRAM_URL: `http://127.0.0.1:${running.port}`,
        NERDGRAM_TOKEN: token,
      }),
      stderr: "pipe",
    });
    try {
      await client.connect(transport);
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual(
        [...READ_TOOL_NAMES, ...WRITE_TOOL_NAMES].sort(),
      );
      const created = await client.callTool({
        name: "nerdgram_create",
        arguments: { path: "Stdio.mmd", content: SOURCE },
      });
      expect(created.isError).not.toBe(true);
      const got = await client.callTool({ name: "nerdgram_get", arguments: { path: "Stdio.mmd" } });
      expect(textOf(got)).toContain("Core");
      await client.callTool({ name: "nerdgram_create", arguments: { path: "Labeled.mmd", content: LABELED } });
      const baked = await client.callTool({ name: "nerdgram_get", arguments: { path: "Labeled.mmd", bakeLabels: true } });
      expect(textOf(baked)).toContain("VLAN 10");
      expect(await fs.readFile(path.join(dir, "Labeled.mmd"), "utf8")).toBe(LABELED);
      await client.callTool({ name: "nerdgram_create", arguments: { path: "Layered.mmd", content: LAYERED } });
      const viewed = await client.callTool({ name: "nerdgram_render", arguments: { path: "Layered.mmd", format: "svg", view: "l2" } });
      expect(viewed.isError, textOf(viewed)).not.toBe(true);
      expect(textOf(viewed)).toContain("L2 view. Parts outside it are dimmed.");
      const badView = await client.callTool({ name: "nerdgram_render", arguments: { path: "Layered.mmd", format: "svg", view: "vlan:30" } });
      expect(badView.isError).toBe(true);
      expect(textOf(badView)).toContain("Views it has: l1, l2.");
      const onDisk = await fs.readFile(path.join(dir, "Stdio.mmd"), "utf8");
      expect(onDisk).toBe(SOURCE);
    } finally {
      await client.close().catch(() => undefined);
      await running.close();
    }
  }, 30_000);

  it("reads and edits tags and linked documents through nerdgram mcp over stdio", async () => {
    const server = app();
    const token = await issueToken(server, "read-write");
    const running = await listen(server);
    const client = new Client({ name: "stdio-tags", version: "1.0.0" });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "src/cli.ts", "mcp"],
      cwd: serverRoot,
      env: childEnv({ NERDGRAM_URL: `http://127.0.0.1:${running.port}`, NERDGRAM_TOKEN: token }),
      stderr: "pipe",
    });
    try {
      await client.connect(transport);
      const json = async (name: string, args: Record<string, unknown>) => {
        const result = await client.callTool({ name, arguments: args });
        expect(result.isError, `${name} ${textOf(result)}`).not.toBe(true);
        return JSON.parse(textOf(result)) as Record<string, unknown>;
      };
      await json("nerdgram_create", { path: "Wan.mmd", content: SOURCE });
      await json("nerdgram_document_import", { path: "Wan.circuits.json", text: "Circuit ID,Carrier\nEXA-7,Example Fiber\n" });
      const linked = await json("nerdgram_link_document", { path: "Wan.mmd", document: "Wan.circuits.json" });
      expect(linked.linked).toMatchObject({ circuitInventories: ["Wan.circuits.json"] });
      const read = await json("nerdgram_tags", { path: "Wan.mmd" });
      expect((read.elements as { ref: string }[]).map((element) => element.ref)).toEqual(["A", "B", "A>B#0"]);
      const edited = await json("nerdgram_tags_update", { path: "Wan.mmd", expectedHash: read.hash, changes: [{ ref: "A>B", add: ["circuit:EXA-7"] }] });
      expect(edited).toMatchObject({ added: 1, elements: [{ ref: "A>B", tags: ["circuit:EXA-7"] }] });
      const stale = await client.callTool({ name: "nerdgram_tags_update", arguments: { path: "Wan.mmd", expectedHash: read.hash, changes: [{ ref: "A", add: ["l1"] }] } });
      expect(stale.isError).toBe(true);
      expect(textOf(stale)).toContain("conflict");
      const inspected = await json("nerdgram_inspect", { path: "Wan.mmd", ref: "A>B" });
      expect(inspected.entries).toEqual([expect.objectContaining({ kind: "wan", tag: "circuit:EXA-7", known: true, path: "Wan.circuits.json" })]);
      const unlinked = await json("nerdgram_unlink_document", { path: "Wan.mmd", document: "Wan.circuits.json" });
      expect(unlinked.linked).toMatchObject({ circuitInventories: [] });
      const text = await fs.readFile(path.join(dir, "Wan.mmd"), "utf8");
      expect(text).toContain("%% nerdgram:tag A>B circuit:EXA-7");
      expect(text).not.toContain("circuitInventories");
    } finally {
      await client.close().catch(() => undefined);
      await running.close();
    }
  }, 30_000);

  it("duplicates to a chosen path and refuses a path that exists", async () => {
    const server = app();
    const token = await issueToken(server, "read-write");
    const running = await listen(server);
    const client = new Client({ name: "duplicate-to", version: "1.0.0" });
    try {
      await client.connect(httpTransport(running.port, token));
      const created = await client.callTool({
        name: "nerdgram_create",
        arguments: { path: "Notes.mmd", content: SOURCE },
      });
      expect(created.isError, textOf(created)).not.toBe(true);
      const copied = await client.callTool({
        name: "nerdgram_duplicate",
        arguments: { path: "Notes.mmd", to: "Archive/West.mmd" },
      });
      expect(copied.isError, textOf(copied)).not.toBe(true);
      expect(JSON.parse(textOf(copied)).path).toBe("Archive/West.mmd");
      expect(await fs.readFile(path.join(dir, "Archive", "West.mmd"), "utf8")).toBe(SOURCE);

      const collision = await client.callTool({
        name: "nerdgram_duplicate",
        arguments: { path: "Notes.mmd", to: "Archive/West.mmd" },
      });
      expect(collision.isError).toBe(true);
      expect(JSON.parse(textOf(collision))).toMatchObject({ status: 409, code: "collision" });
      expect(await fs.readFile(path.join(dir, "Notes.mmd"), "utf8")).toBe(SOURCE);

      const omitted = await client.callTool({
        name: "nerdgram_duplicate",
        arguments: { path: "Notes.mmd" },
      });
      expect(omitted.isError, textOf(omitted)).not.toBe(true);
      expect(JSON.parse(textOf(omitted)).path).toBe("Notes (copy).mmd");
    } finally {
      await client.close().catch(() => undefined);
      await running.close();
    }
  });

  it("accepts an extra _rationale argument on every tool", async () => {
    const server = app();
    const token = await issueToken(server, "read-write");
    const running = await listen(server);
    const client = new Client({ name: "rationale", version: "1.0.0" });
    const rationale = "because the diagram should stay";
    const called = new Set<string>();
    async function call(name: string, args: Record<string, unknown>) {
      called.add(name);
      const result = await client.callTool({
        name,
        arguments: { ...args, _rationale: rationale },
      });
      expect(result.isError, `${name} ${textOf(result)}`).not.toBe(true);
      expect(textOf(result), name).not.toContain(rationale);
      expect(textOf(result), name).not.toContain("_rationale");
      return result;
    }
    try {
      await client.connect(httpTransport(running.port, token));
      await call("nerdgram_list", {});
      await call("nerdgram_mkdir", { path: "Sites" });
      await call("nerdgram_create", { path: "Sites/Campus.mmd", content: SOURCE });
      expect(await fs.readFile(path.join(dir, "Sites", "Campus.mmd"), "utf8")).toBe(SOURCE);
      const got = JSON.parse(textOf(await call("nerdgram_get", { path: "Sites/Campus.mmd" }))) as { hash: string };
      await call("nerdgram_search", { q: "Core" });
      const found = JSON.parse(textOf(await call("nerdgram_find_value", { q: "Core", kinds: ["diagram"] }))) as {
        documents: { path: string; kind: string }[];
      };
      expect(found.documents).toContainEqual(expect.objectContaining({ path: "Sites/Campus.mmd", kind: "diagram" }));
      await call("nerdgram_export", { path: "Sites" });
      await call("nerdgram_lint", { path: "Sites/Campus.mmd" });
      const svg = await call("nerdgram_render", { path: "Sites/Campus.mmd", format: "svg" });
      expect(textOf(svg)).toContain("<svg");
      const next = "flowchart LR\n  A[Core] --> B[Hub]\n";
      await call("nerdgram_put", { path: "Sites/Campus.mmd", content: next, expectedHash: got.hash });
      const history = JSON.parse(textOf(await call("nerdgram_history", { path: "Sites/Campus.mmd" }))) as {
        revisions: { id: string }[];
      };
      expect(history.revisions.length).toBeGreaterThan(0);
      await call("nerdgram_diff", { path: "Sites/Campus.mmd", from: history.revisions[0]!.id, to: "current" });
      await call("nerdgram_baseline", { path: "Sites/Campus.mmd", name: "kept" });
      const duplicated = JSON.parse(textOf(await call("nerdgram_duplicate", { path: "Sites/Campus.mmd" }))) as {
        path: string;
      };
      expect(duplicated.path).toBe("Sites/Campus (copy).mmd");
      await call("nerdgram_rename", { from: "Sites/Campus (copy).mmd", to: "Sites/East.mmd" });
      await call("nerdgram_move", { from: "Sites/East.mmd", toFolder: "" });
      const csv = "Local Device,Remote Device\nCore,Edge\n";
      await call("nerdgram_generate", { path: "Gen.mmd", data: csv, format: "csv" });
      await call("nerdgram_refresh", { path: "Gen.mmd", data: "Local Device,Remote Device\nCore,West\n" });
      await call("nerdgram_upsert", { path: "Gen.mmd", data: csv, format: "csv" });
      const preview = JSON.parse(
        textOf(await call("nerdgram_replace_preview", { find: "Edge", replace: "North" })),
      ) as { files: { path: string; hash: string }[] };
      const target = preview.files.find((file) => file.path === "Gen.mmd");
      expect(target, textOf({ content: [{ type: "text", text: JSON.stringify(preview) }] })).toBeTruthy();
      await call("nerdgram_replace_apply", {
        find: "Edge",
        replace: "North",
        files: [{ path: target!.path, hash: target!.hash }],
      });
      await call("nerdgram_trash", { path: "East.mmd" });
      await call("nerdgram_document_templates", { kind: "racks" });
      await call("nerdgram_document_create", { path: "Sites/Hall.racks.json", template: RACKS_TEMPLATES[0]!.id });
      const rack = JSON.parse(textOf(await call("nerdgram_document_get", { path: "Sites/Hall.racks.json" }))) as {
        hash: string;
        document: Record<string, unknown>;
      };
      await call("nerdgram_document_put", { path: "Sites/Hall.racks.json", document: { ...rack.document, name: "Hall B" }, expectedHash: rack.hash });
      await call("nerdgram_documents", { kind: "racks", q: "hall" });
      await call("nerdgram_document_check", { path: "Sites/Hall.racks.json" });
      await call("nerdgram_document_csv", { path: "Sites/Hall.racks.json" });
      await call("nerdgram_rack_elevation", { path: "Sites/Hall.racks.json" });
      const used = JSON.parse(textOf(await call("nerdgram_device_usage", { path: "Sites/Hall.racks.json" }))) as { devices: { name: string; rack: string }[] };
      await call("nerdgram_port_usage", { path: "Sites/Hall.racks.json" });
      await call("nerdgram_free_ports", { path: "Sites/Hall.racks.json", poe: "PoE" });
      await call("nerdgram_rack_space", { path: "Sites/Hall.racks.json", height: 1, face: "rear", fullDepth: true, power: 100 });
      const device = used.devices[0]!;
      await call("nerdgram_impact", { kind: "device", path: "Sites/Hall.racks.json", id: used.devices.find((item) => used.devices.filter((other) => other.name === item.name).length === 1)!.name });
      const planned = JSON.parse(textOf(await call("nerdgram_impact_runbook", { path: "Sites/Change.runbook.json", items: [{ kind: "device", path: "Sites/Hall.racks.json", id: used.devices.find((item) => used.devices.filter((other) => other.name === item.name).length === 1)!.name }] }))) as { path: string; steps: number };
      expect(planned).toMatchObject({ path: "Sites/Change.runbook.json" });
      expect(planned.steps).toBeGreaterThanOrEqual(2);
      await call("nerdgram_device_rename", { path: "Sites/Hall.racks.json", changes: [{ from: device.name, to: "renamed-device", rack: device.rack }] });
      await call("nerdgram_document_import", { path: "Sites/Campus.cablemap.json", text: "Cable ID,Source panel,Destination panel\nC-1,FPP1,FPP2\n" });
      await call("nerdgram_cable_trace", { path: "Sites/Campus.cablemap.json", cable: "C-1" });
      const neighbors = JSON.parse(
        textOf(await call("nerdgram_cablemap_check_neighbors", { path: "Sites/Campus.cablemap.json", output: "Device ID: sw2\nInterface: Gi0/1,  Port ID (outgoing port): Gi0/2\n", localDevice: "sw1" })),
      ) as { findings: { kind: string }[] };
      expect(neighbors.findings.map((item) => item.kind)).toEqual(["missing"]);
      await call("nerdgram_cablemap_usage", { path: "Sites/Campus.cablemap.json" });
      await call("nerdgram_cablemap_retag", { path: "Sites/Campus.cablemap.json", changes: [{ from: "C-1", to: "C-2" }] });
      await call("nerdgram_document_import", { path: "Sites/Wan.circuits.json", text: "Circuit ID,Carrier\nEXA-1,Example Fiber\n" });
      await call("nerdgram_circuit_usage", { path: "Sites/Wan.circuits.json" });
      await call("nerdgram_circuit_retag", { path: "Sites/Wan.circuits.json", changes: [{ from: "EXA-1", to: "EXA-2" }] });
      await call("nerdgram_document_create", { path: "Sites/Lab.ipplan.json", template: IPPLAN_TEMPLATES[0]!.id });
      await call("nerdgram_ipplan_usage", { path: "Sites/Lab.ipplan.json" });
      await call("nerdgram_ipplan_next_free", { path: "Sites/Lab.ipplan.json", block: "198.51.100.0/24", length: 25 });
      await call("nerdgram_ipplan_config", { path: "Sites/Lab.ipplan.json", vendor: "eos" });
      const compared = JSON.parse(textOf(await call("nerdgram_ipplan_check_config", { path: "Sites/Lab.ipplan.json", config: "hostname lab\nvlan 3999\n" }))) as { findings: { message: string }[] };
      expect(compared.findings.map((item) => item.message)).toEqual(["VLAN 3999 is defined in the configuration but not in the plan."]);
      await call("nerdgram_ipplan_retag", { path: "Sites/Lab.ipplan.json", changes: [{ kind: "vlan", from: 10, to: 110 }] });
      await call("nerdgram_create", { path: "Sites/Tagged.mmd", content: SOURCE });
      await call("nerdgram_link_document", { path: "Sites/Tagged.mmd", document: "Sites/Campus.cablemap.json" });
      const tags = JSON.parse(textOf(await call("nerdgram_tags", { path: "Sites/Tagged.mmd" }))) as { hash: string };
      await call("nerdgram_tags_update", { path: "Sites/Tagged.mmd", changes: [{ ref: "A>B", add: ["cable:C-2"] }], expectedHash: tags.hash });
      await call("nerdgram_inspect", { path: "Sites/Tagged.mmd", ref: "A>B" });
      await call("nerdgram_unlink_document", { path: "Sites/Tagged.mmd", document: "Sites/Campus.cablemap.json" });
      expect(await fs.readFile(path.join(dir, "Sites", "Tagged.mmd"), "utf8")).toContain("%% nerdgram:tag A>B cable:C-2");
      await call("nerdgram_document_create", { path: "Sites/Campus.site.json", document: { ...emptySite("Campus"), links: [{ path: "Sites/Tagged.mmd" }] } });
      const site = JSON.parse(textOf(await call("nerdgram_site", { path: "Sites/Campus.site.json" }))) as { items: { path: string; status: string }[] };
      expect(site.items).toEqual([expect.objectContaining({ path: "Sites/Tagged.mmd", status: "ok" })]);
      const linked = JSON.parse(textOf(await call("nerdgram_site_link", { path: "Sites/Campus.site.json", suggested: true }))) as { linked: unknown[] };
      expect(linked.linked).toEqual([]);
      const archive = JSON.parse(textOf(await call("nerdgram_site_export", { path: "Sites/Campus.site.json", format: "tar.gz" }))) as { path: string; bytes: number };
      expect((await fs.stat(archive.path)).size).toBe(archive.bytes);
      await fs.rm(archive.path);
      expect([...called].sort()).toEqual([...READ_TOOL_NAMES, ...WRITE_TOOL_NAMES].sort());
      expect(await fs.readFile(path.join(dir, "Sites", "Campus.mmd"), "utf8")).toBe(next);
      expect(await fs.readFile(path.join(dir, "Sites", "Campus.mmd"), "utf8")).not.toContain(rationale);
    } finally {
      await client.close().catch(() => undefined);
      await running.close();
    }
  }, 120_000);

  it("exits when nerdgram mcp has no token", async () => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/cli.ts", "mcp"], {
      cwd: serverRoot,
      env: childEnv({ NERDGRAM_TOKEN: "", NERDGRAM_URL: "http://127.0.0.1:9" }),
    });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const code = await new Promise<number>((resolve) => {
      child.on("close", (status) => resolve(status ?? 1));
    });
    expect(code).toBe(1);
    expect(stderr).toMatch(/NERDGRAM_TOKEN/);
  });
});

function httpTransport(port: number, token: string): StreamableHTTPClientTransport {
  return new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function initializeBody(id: number) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "lan-test", version: "1.0.0" },
    },
  };
}

async function openMcp(server: ReturnType<typeof app>, host: string, token: string): Promise<string> {
  const opened = await request(server)
    .post("/mcp")
    .set("Host", host)
    .set("Content-Type", "application/json")
    .set("Accept", "application/json, text/event-stream")
    .set("Authorization", `Bearer ${token}`)
    .send(initializeBody(1));
  expect(opened.status, JSON.stringify(opened.body)).toBe(200);
  const session = opened.headers["mcp-session-id"];
  expect(typeof session).toBe("string");
  return session as string;
}

async function mcpCall(
  server: ReturnType<typeof app>,
  host: string,
  token: string,
  session: string,
  method: string,
  params: unknown,
) {
  return request(server)
    .post("/mcp")
    .set("Host", host)
    .set("Content-Type", "application/json")
    .set("Accept", "application/json, text/event-stream")
    .set("Authorization", `Bearer ${token}`)
    .set("mcp-session-id", session)
    .send({ jsonrpc: "2.0", id: 2, method, params });
}

function toolNames(body: { result?: { tools?: { name?: string }[] } }): string[] {
  const tools = body.result?.tools;
  expect(Array.isArray(tools)).toBe(true);
  return (tools ?? []).map((tool) => String(tool.name)).sort();
}

function toolIsError(body: { error?: unknown; result?: { isError?: boolean } }): boolean {
  if (body.error) return true;
  return body.result?.isError === true;
}
