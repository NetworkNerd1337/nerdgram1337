import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const body = { jsonrpc: "2.0", id: 1, method: "initialize", params: {} };

function app(extra: Parameters<typeof createApp>[0] = {}) {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    ...extra,
  });
}

describe("MCP request rate limit", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("returns 429 once a client and token pass the limit", async () => {
    const limited = app({ mcpRate: { limit: 2, windowMs: 60_000 } });
    const send = (token: string) =>
      request(limited)
        .post("/mcp")
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .set("Authorization", `Bearer ${token}`)
        .send(body);

    const first = await send("ng_a");
    const second = await send("ng_a");
    const third = await send("ng_a");
    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
    expect(third.status).toBe(429);
    expect(third.type).toBe("application/json");
    expect(third.body).toEqual({ error: "Too many MCP requests.", code: "rate_limited" });

    const otherToken = await send("ng_b");
    expect(otherToken.status).toBe(401);
  });

  it("keeps a normal session under the default limit", async () => {
    const server = app();
    for (let i = 0; i < 8; i += 1) {
      const response = await request(server)
        .post("/mcp")
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .set("Authorization", "Bearer ng_session")
        .send(body);
      expect(response.status).toBe(401);
    }
  });
});
