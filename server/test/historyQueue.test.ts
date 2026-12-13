import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { main } from "../src/cli.js";
import { closeRenderer } from "../src/renderDiagram.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const SOURCE = "flowchart LR\n  A[Router] --> B[Switch]\n";
const HOLDER = "flowchart LR\n  A[Router] --> B[Switch]\n  B --> C[Holder]\n";
const PEER = "flowchart LR\n  A[Router] --> B[Switch]\n  B --> D[Peer]\n";

const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

describe("history index queue", () => {
  let dir = "";
  let cleanup = async () => {};
  const server = app();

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

  async function createDiagram(filePath: string): Promise<{ hash: string }> {
    const created = await request(server).put("/api/file").set(json).send({ path: filePath, content: SOURCE });
    expect(created.status).toBe(200);
    return { hash: created.body.hash as string };
  }

  async function revisions(filePath: string): Promise<{ id: string; name: string | null }[]> {
    const listed = await request(server).get("/api/history").query({ path: filePath }).set("Host", HOST);
    expect(listed.status).toBe(200);
    return listed.body.revisions as { id: string; name: string | null }[];
  }

  async function expectReadable(filePath: string, id: string): Promise<void> {
    const read = await request(server).get("/api/history/revision").query({ path: filePath, id }).set("Host", HOST);
    expect(read.status, id).toBe(200);
    expect(read.body.id).toBe(id);
  }

  async function lock(filePath: string): Promise<string> {
    const held = await request(server).post("/api/lock").set(json).send({ path: filePath, sessionId: "editor-tab" });
    expect(held.status).toBe(200);
    return held.body.token as string;
  }

  async function save(filePath: string, content: string, lockToken?: string) {
    return request(server).put("/api/file").set(json).send({
      path: filePath,
      content,
      force: true,
      ...(lockToken ? { lockToken } : {}),
    });
  }

  async function baseline(filePath: string, name: string, route: "/api/history/baseline" | "/api/v1/history/baseline" = "/api/history/baseline", token?: string) {
    const call = request(server).post(route).set(json);
    if (token) call.set("Authorization", `Bearer ${token}`);
    return call.send({ path: filePath, name });
  }

  it("keeps a concurrent save and baseline, two baselines, and two saves", async () => {
    await createDiagram("Lab/Open.mmd");
    const saved = save("Lab/Open.mmd", HOLDER);
    const named = baseline("Lab/Open.mmd", "Pre-change CHG-0001");
    const [saveResult, baselineResult] = await Promise.all([saved, named]);
    expect(saveResult.status).toBe(200);
    expect(baselineResult.status).toBe(201);
    const saveId = saveResult.body.revisionId as string;
    const baselineId = baselineResult.body.id as string;
    const listed = await revisions("Lab/Open.mmd");
    expect(listed.map((item) => item.id)).toEqual(expect.arrayContaining([saveId, baselineId]));
    await expectReadable("Lab/Open.mmd", saveId);
    await expectReadable("Lab/Open.mmd", baselineId);

    const first = baseline("Lab/Open.mmd", "Audit A");
    const clash = baseline("Lab/Open.mmd", "Audit A");
    const second = baseline("Lab/Open.mmd", "Audit B");
    const settled = await Promise.all([first, clash, second]);
    const created = settled.filter((item) => item.status === 201);
    const rejected = settled.filter((item) => item.status === 409);
    expect(created).toHaveLength(2);
    expect(rejected).toHaveLength(1);
    const afterBaselines = await revisions("Lab/Open.mmd");
    expect(afterBaselines.some((item) => item.name === "Audit A")).toBe(true);
    expect(afterBaselines.some((item) => item.name === "Audit B")).toBe(true);
    for (const item of afterBaselines) await expectReadable("Lab/Open.mmd", item.id);

    const left = save("Lab/Open.mmd", PEER);
    const right = save("Lab/Open.mmd", `${PEER}  D --> E[Next]\n`);
    const [leftResult, rightResult] = await Promise.all([left, right]);
    expect(leftResult.status).toBe(200);
    expect(rightResult.status).toBe(200);
    const leftId = leftResult.body.revisionId as string;
    const rightId = rightResult.body.revisionId as string;
    expect(leftId).toBeTruthy();
    expect(rightId).toBeTruthy();
    const afterSaves = await revisions("Lab/Open.mmd");
    expect(afterSaves.map((item) => item.id)).toEqual(expect.arrayContaining([leftId, rightId]));
    await expectReadable("Lab/Open.mmd", leftId);
    await expectReadable("Lab/Open.mmd", rightId);
  });

  it("keeps concurrent history on a locked diagram and still allows baselines", async () => {
    const created = await createDiagram("Lab/Locked.mmd");
    const lockToken = await lock("Lab/Locked.mmd");
    const blocked = await request(server).put("/api/file").set(json).send({ path: "Lab/Locked.mmd", content: PEER, force: true });
    expect(blocked.status).toBe(423);

    const saved = save("Lab/Locked.mmd", HOLDER, lockToken);
    const named = baseline("Lab/Locked.mmd", "Locked baseline");
    const [saveResult, baselineResult] = await Promise.all([saved, named]);
    expect(saveResult.status).toBe(200);
    expect(baselineResult.status).toBe(201);
    const listed = await revisions("Lab/Locked.mmd");
    expect(listed.map((item) => item.id)).toEqual(
      expect.arrayContaining([saveResult.body.revisionId as string, baselineResult.body.id as string]),
    );
    for (const item of listed) await expectReadable("Lab/Locked.mmd", item.id);

    const pair = await Promise.all([
      baseline("Lab/Locked.mmd", "Lock A"),
      baseline("Lab/Locked.mmd", "Lock B"),
    ]);
    expect(pair.map((item) => item.status)).toEqual([201, 201]);
    const saves = await Promise.all([
      save("Lab/Locked.mmd", PEER, lockToken),
      save("Lab/Locked.mmd", `${HOLDER}  C --> F[More]\n`, lockToken),
    ]);
    expect(saves.map((item) => item.status)).toEqual([200, 200]);
    const ids = [
      ...pair.map((item) => item.body.id as string),
      ...saves.map((item) => item.body.revisionId as string),
    ];
    const after = await revisions("Lab/Locked.mmd");
    expect(after.map((item) => item.id)).toEqual(expect.arrayContaining(ids));
    for (const id of ids) await expectReadable("Lab/Locked.mmd", id);
    expect(created.hash).toBeTruthy();
  });
});

describe("baselines on a locked diagram", () => {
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

  it("succeeds on the browser route, /api/v1, the CLI, and MCP without changing the file", async () => {
    const server = app();
    const created = await request(server).put("/api/file").set(json).send({
      path: "Lab/Site-A.mmd",
      content: SOURCE,
    });
    expect(created.status).toBe(200);
    const before = await fs.readFile(path.join(dir, "Lab", "Site-A.mmd"), "utf8");
    const held = await request(server).post("/api/lock").set(json).send({
      path: "Lab/Site-A.mmd",
      sessionId: "editor-tab-R",
    });
    expect(held.status).toBe(200);

    const browser = await request(server).post("/api/history/baseline").set(json).send({
      path: "Lab/Site-A.mmd",
      name: "Audit browser",
    });
    expect(browser.status).toBe(201);

    const token = await request(server)
      .post("/api/tokens")
      .set(json)
      .send({ name: "history", scope: "read-write" });
    expect(token.status).toBe(201);
    const secret = token.body.token as string;
    const v1 = await request(server)
      .post("/api/v1/history/baseline")
      .set(json)
      .set("Authorization", `Bearer ${secret}`)
      .send({ path: "Lab/Site-A.mmd", name: "Audit v1" });
    expect(v1.status).toBe(201);
    const renamed = await request(server)
      .patch("/api/v1/history/baseline")
      .set(json)
      .set("Authorization", `Bearer ${secret}`)
      .send({ path: "Lab/Site-A.mmd", id: v1.body.id, name: "Audit v1 renamed" });
    expect(renamed.status).toBe(200);
    const removed = await request(server)
      .delete("/api/v1/history/baseline")
      .set(json)
      .set("Authorization", `Bearer ${secret}`)
      .send({ path: "Lab/Site-A.mmd", id: v1.body.id });
    expect(removed.status).toBe(200);

    const httpServer = http.createServer(server);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const address = httpServer.address();
    if (!address || typeof address === "string") throw new Error("no port");
    const port = address.port;
    try {
      let stdout = "";
      const code = await main(["baseline", "Lab/Site-A.mmd", "--name", "Audit CLI", "--url", `http://127.0.0.1:${port}`, "--token", secret], {
        stdout: (chunk) => {
          stdout += chunk;
        },
        stderr: () => undefined,
      });
      expect(code, stdout).toBe(0);

      const client = new Client({ name: "baseline-lock", version: "1.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${secret}` } },
        }),
      );
      try {
        const result = await client.callTool({
          name: "nerdgram_baseline",
          arguments: { path: "Lab/Site-A.mmd", name: "Audit MCP" },
        });
        expect(result.isError).not.toBe(true);
      } finally {
        await client.close().catch(() => undefined);
      }
    } finally {
      await new Promise<void>((resolve) => {
        httpServer.closeAllConnections();
        httpServer.close(() => resolve());
      });
    }

    expect(await fs.readFile(path.join(dir, "Lab", "Site-A.mmd"), "utf8")).toBe(before);
    const listed = await request(server).get("/api/history").query({ path: "Lab/Site-A.mmd" }).set("Host", HOST);
    const names = (listed.body.revisions as { name: string | null }[]).map((item) => item.name);
    expect(names).toEqual(expect.arrayContaining(["Audit browser", "Audit CLI", "Audit MCP"]));
  });
});
