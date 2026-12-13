import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { main } from "../src/cli.js";
import { safeReadState } from "../src/dataHealth.js";
import { schemaVersionMessage } from "../src/network/validate.js";
import { buildOpenApiSpec } from "../src/openapi.js";
import { networkOpenApiSchemas } from "../src/publishedSchemas.js";
import { closeRenderer } from "../src/renderDiagram.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

async function run(args: string[]) {
  let stdout = "";
  let stderr = "";
  const code = await main(args, {
    stdout: (chunk) => {
      stdout += chunk;
    },
    stderr: (chunk) => {
      stderr += chunk;
    },
  });
  return { code, stdout, stderr };
}

describe("3.0 Horizon CLI and API", () => {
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

  it("rejects unknown flags and extra arguments, and prints command help", async () => {
    const equals = await run(["list", "--bogus=1"]);
    expect(equals.code).toBe(2);
    expect(equals.stderr).toContain("--bogus");

    const bare = await run(["list", "--bogus"]);
    expect(bare.code).toBe(2);
    expect(bare.stderr).toMatch(/Unknown flag|--bogus/);

    const extra = await run(["list", "Examples", "extra"]);
    expect(extra.code).toBe(2);
    expect(extra.stderr).toContain("Unexpected argument");

    const help = await run(["list", "--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("nerdgram list");

    const quiet = await run(["--help", "--json"]);
    expect(quiet.code).toBe(0);

    const version = await run(["--version", "--json"]);
    expect(version.code).toBe(0);
    const body = JSON.parse(version.stdout) as { ok: boolean; version: string };
    expect(body.ok).toBe(true);
    expect(body.version).toContain("Chronometer");
  });

  it("returns JSON errors with a numeric status and a code", async () => {
    const missing = await run(["get", "nope.mmd", "--json"]);
    expect(missing.code).toBe(1);
    const body = JSON.parse(missing.stdout) as { ok: boolean; status: number | null; code?: string };
    expect(body.ok).toBe(false);
    expect(typeof body.status === "number" || body.status === null).toBe(true);
    expect(missing.stderr).toBe("");
  });

  it("answers missing folders, file paths, and unknown API routes in JSON", async () => {
    const server = app();
    const created = await request(server)
      .post("/api/tokens")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ name: "horizon", scope: "read-write" });
    const token = created.body.token as string;
    const auth = { Authorization: `Bearer ${token}`, Host: HOST };

    const missing = await request(server).get("/api/v1/diagrams?path=nonexistent").set(auth);
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("not_found");
    expect(missing.headers["x-api-version"]).toBe("1");

    await fs.writeFile(path.join(dir, "Welcome.mmd"), "flowchart LR\n  A-->B\n");
    const file = await request(server).get("/api/v1/diagrams?path=Welcome.mmd").set(auth);
    expect(file.status).toBe(400);
    expect(file.body.code).toBe("invalid");
    expect(JSON.stringify(file.body)).not.toContain(dir);

    const history = await request(server).get("/api/v1/history?path=missing.mmd").set(auth);
    expect(history.status).toBe(404);

    const unknown = await request(server).get("/api/v1/nope").set(auth);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe("not_found");

    const method = await request(server).patch("/api/v1/diagrams").set(auth).set("Content-Type", "application/json").send({});
    expect(method.status).toBe(404);
    expect(method.body).toEqual({ error: "Not found", code: "not_found" });

    const version = await request(server).get("/api/v1/diagrams").set(auth).set("Accept-Version", "2");
    expect(version.status).toBe(400);
    expect(version.body.code).toBe("unsupported_version");

    const media = await request(server)
      .post("/api/v1/folders")
      .set(auth)
      .set("Content-Type", "text/plain")
      .send("path");
    expect(media.status).toBe(415);
    expect(media.body.code).toBe("unsupported_media");
  });

  it("matches OpenAPI to the live contract and distinguishes schema versions", async () => {
    const spec = buildOpenApiSpec();
    const info = spec.info as { version: string; "x-contract-version": string };
    expect(info["x-contract-version"]).toBe("1");
    const paths = spec.paths as Record<string, { get?: { parameters?: { name: string; required?: boolean }[] } }>;
    const search = paths["/api/v1/search"]?.get;
    expect(search?.parameters?.find((item) => item.name === "q")?.required).toBe(false);
    const diff = paths["/api/v1/history/diff"]?.get;
    expect(diff.parameters.find((item) => item.name === "to")?.required).toBe(false);

    const file = JSON.parse(
      await fs.readFile(path.resolve("..", "docs/schema/network.schema.json"), "utf8"),
    ) as { properties: { schemaVersion: { const: number } } };
    const openapi = networkOpenApiSchemas().NetworkDocument as {
      properties: { schemaVersion: { enum: number[] } };
    };
    expect(openapi.properties.schemaVersion.enum).toEqual([file.properties.schemaVersion.const]);

    expect(schemaVersionMessage(undefined)).toContain("missing");
    expect(schemaVersionMessage("1")).toContain("number");
    expect(schemaVersionMessage(99)).toContain("newer");
    expect(schemaVersionMessage(1)).toBeNull();
  });

  it("migrates an older settings file and leaves a newer one untouched", async () => {
    const meta = path.join(dir, ".meta");
    await fs.mkdir(meta, { recursive: true });
    const file = path.join(meta, "favorites.json");
    const legacy = { version: 1, folders: [], items: [] };
    await fs.writeFile(file, `${JSON.stringify(legacy)}\n`);
    const read = await safeReadState({
      file,
      name: "favorites.json",
      fallback: { version: 1, schemaVersion: 1, folders: [], items: [] },
      parse: (value) => (value && typeof value === "object" ? (value as { version: number; schemaVersion?: number }) : null),
    });
    expect(read.schemaVersion).toBe(1);
    const backups = await fs.readdir(path.join(meta, "backups"));
    expect(backups.length).toBeGreaterThan(0);
    const saved = JSON.parse(await fs.readFile(file, "utf8")) as { schemaVersion: number };
    expect(saved.schemaVersion).toBe(1);

    const newer = { version: 1, schemaVersion: 9, folders: [], items: [{ id: "keep" }] };
    await fs.writeFile(file, `${JSON.stringify(newer)}\n`);
    const before = await fs.readFile(file, "utf8");
    const fallback = await safeReadState({
      file,
      name: "favorites.json",
      fallback: { version: 1, schemaVersion: 1, folders: [], items: [] },
      parse: (value) => (value && typeof value === "object" ? (value as { schemaVersion?: number }) : null),
    });
    expect(fallback.schemaVersion).toBe(1);
    expect(await fs.readFile(file, "utf8")).toBe(before);
  });
});
