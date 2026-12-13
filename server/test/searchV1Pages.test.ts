import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { main } from "../src/cli.js";
import { createLocalBackend } from "../src/mcp/localBackend.js";
import { createRateLimiter } from "../src/renderDiagram.js";
import { discardSearchCache, MAX_SEARCH_RESULTS } from "../src/search.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };
const MATCHES = MAX_SEARCH_RESULTS + 5;

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

function hitKey(hit: { path: string; line: number | null; matchStart: number }): string {
  return `${hit.path}\n${hit.line ?? ""}\n${hit.matchStart}`;
}

describe("v1, CLI, and MCP search paging", () => {
  let cleanup = async () => {};
  const server = app();
  let token = "";

  beforeEach(async () => {
    discardSearchCache();
    cleanup = (await makeTempDataDir()).cleanup;
    const created = await request(server).post("/api/tokens").set(json).send({ name: "search-pages", scope: "read" });
    expect(created.status).toBe(201);
    token = created.body.token as string;
  });

  afterEach(async () => {
    discardSearchCache();
    await cleanup();
  });

  async function seed() {
    const body = "flowchart LR\n  A[UniqueCap]\n";
    await Promise.all(
      Array.from({ length: MATCHES }, (_, index) =>
        fs.writeFile(path.join(process.env.NERDGRAM_DATA_DIR as string, `Cap${String(index).padStart(2, "0")}.mmd`), body),
      ),
    );
  }

  it("pages every v1 match in order, and leaves the uncapped call unchanged", async () => {
    await seed();
    const auth = { Authorization: `Bearer ${token}`, Host: HOST };
    const plain = await request(server).get("/api/v1/search").query({ q: "UniqueCap" }).set(auth);
    expect(plain.status).toBe(200);
    expect(Object.keys(plain.body)).toEqual(["query", "truncated", "hits"]);
    expect(plain.body.truncated).toBe(true);
    expect(plain.body.hits).toHaveLength(MAX_SEARCH_RESULTS);
    expect(plain.body.total).toBeUndefined();
    expect(plain.body.nextCursor).toBeUndefined();

    const browser = await request(server).get("/api/search").query({ q: "UniqueCap" }).set("Host", HOST);
    expect(browser.body).toEqual(plain.body);

    const seen = new Set<string>();
    const ordered: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    let total = 0;
    do {
      const page = await request(server)
        .get("/api/v1/search")
        .query({ q: "UniqueCap", limit: "20", ...(cursor ? { cursor } : {}) })
        .set(auth);
      expect(page.status).toBe(200);
      expect(page.body.truncated).toBe(false);
      expect(page.body.total).toBe(MATCHES);
      total = page.body.total as number;
      for (const hit of page.body.hits as { path: string; line: number | null; matchStart: number }[]) {
        const key = hitKey(hit);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
        ordered.push(hit.path);
      }
      cursor = page.body.nextCursor ?? undefined;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen.size).toBe(MATCHES);
    expect(ordered).toEqual([...ordered].sort((a, b) => a.localeCompare(b)));
    expect(total).toBe(MATCHES);

    const badLimit = await request(server).get("/api/v1/search").query({ q: "UniqueCap", limit: "0" }).set(auth);
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.code).toBe("invalid");
    const huge = await request(server).get("/api/v1/search").query({ q: "UniqueCap", limit: "501" }).set(auth);
    expect(huge.status).toBe(400);
    const badCursor = await request(server).get("/api/v1/search").query({ q: "UniqueCap", limit: "20", cursor: "!!!" }).set(auth);
    expect(badCursor.status).toBe(400);
    expect(badCursor.body.code).toBe("invalid");
  });

  it("lets nerdgram search --all follow nextCursor, and leaves the default output unchanged", async () => {
    await seed();
    const running = await listen(server);
    const url = `http://127.0.0.1:${running.port}`;
    const stdout: string[] = [];
    const io = {
      stdout: (chunk: string) => stdout.push(chunk),
      stderr: () => undefined,
      env: { NERDGRAM_URL: url, NERDGRAM_TOKEN: token } as NodeJS.ProcessEnv,
    };
    try {
      stdout.length = 0;
      expect(await main(["search", "UniqueCap", "--json"], io)).toBe(0);
      const capped = JSON.parse(stdout.join("")) as { hits: unknown[]; total?: number; nextCursor?: string };
      expect(capped.hits).toHaveLength(MAX_SEARCH_RESULTS);
      expect(capped.total).toBeUndefined();
      expect(capped.nextCursor).toBeUndefined();

      stdout.length = 0;
      expect(await main(["search", "UniqueCap", "--all", "--json", "--url", url, "--token", token], io)).toBe(0);
      const every = JSON.parse(stdout.join("")) as { hits: { path: string }[]; total: number; nextCursor: string | null };
      expect(every.hits).toHaveLength(MATCHES);
      expect(every.total).toBe(MATCHES);
      expect(every.nextCursor).toBeNull();
      expect(new Set(every.hits.map((hit) => hit.path)).size).toBe(MATCHES);
    } finally {
      await running.close();
    }
  });

  it("pages the MCP search tool past the old cap", async () => {
    await seed();
    const backend = createLocalBackend({ tokenId: "search-pages", limiter: createRateLimiter() });
    const first = (await backend.search({ q: "UniqueCap", limit: 20 })) as {
      hits: { path: string }[];
      total: number;
      nextCursor: string | null;
      truncated: boolean;
    };
    expect(first.truncated).toBe(false);
    expect(first.total).toBe(MATCHES);
    expect(first.hits).toHaveLength(20);
    expect(first.nextCursor).toBeTruthy();
    const second = (await backend.search({ q: "UniqueCap", limit: 20, cursor: first.nextCursor as string })) as {
      hits: { path: string }[];
      nextCursor: string | null;
    };
    expect(second.hits).toHaveLength(20);
    expect(second.hits[0]?.path).not.toBe(first.hits[0]?.path);
    const plain = (await backend.search({ q: "UniqueCap" })) as { hits: unknown[]; truncated: boolean; nextCursor?: string };
    expect(plain.hits).toHaveLength(MAX_SEARCH_RESULTS);
    expect(plain.truncated).toBe(true);
    expect(plain.nextCursor).toBeUndefined();
  });
});

function listen(application: ReturnType<typeof createApp>): Promise<{ port: number; close: () => Promise<void> }> {
  const httpServer = http.createServer(application);
  return new Promise((resolve) => {
    httpServer.listen(0, "127.0.0.1", () => {
      const address = httpServer.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        port: address.port,
        close: () =>
          new Promise((done) => {
            httpServer.close(() => done());
          }),
      });
    });
  });
}
