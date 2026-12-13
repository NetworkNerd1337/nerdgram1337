import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { REPO_ROOT } from "../src/paths.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const indexFile = path.join(REPO_ROOT, "client", "dist", "index.html");

describe("SPA fallback", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  function app() {
    return createApp({
      mode: "production",
      port: 8787,
      bindHosts: ["127.0.0.1", "::1"],
      allowedHosts: [],
    });
  }

  it("keeps an unknown API path on the Cannot GET 404 and does not return the client page", async () => {
    const missing = await request(app()).get("/api/not-a-real-route").set("Host", HOST);
    expect(missing.status).toBe(404);
    expect(missing.type).toBe("application/json");
    expect(missing.body).toEqual({ error: "Not found", code: "not_found" });
    expect(missing.text).not.toContain("nerdgram.appearance");
  });

  it("serves index.html for /health and a deep client URL", async () => {
    expect(fs.existsSync(indexFile)).toBe(true);
    const page = fs.readFileSync(indexFile, "utf8");
    const health = await request(app()).get("/health").set("Host", HOST);
    const deep = await request(app()).get("/edit/Sites/Lab.mmd").set("Host", HOST);
    expect(health.status).toBe(200);
    expect(health.type).toBe("text/html");
    expect(health.text).toBe(page);
    expect(deep.status).toBe(200);
    expect(deep.text).toBe(page);
  });

  it("rate-limits the page fallback without changing the first responses", async () => {
    expect(fs.existsSync(indexFile)).toBe(true);
    const page = fs.readFileSync(indexFile, "utf8");
    const limited = createApp({
      mode: "production",
      port: 8787,
      bindHosts: ["127.0.0.1", "::1"],
      allowedHosts: [],
      pageRate: { limit: 2, windowMs: 60_000 },
    });
    const first = await request(limited).get("/health").set("Host", HOST);
    const second = await request(limited).get("/edit/Sites/Lab.mmd").set("Host", HOST);
    const third = await request(limited).get("/health").set("Host", HOST);
    expect(first.status).toBe(200);
    expect(first.text).toBe(page);
    expect(second.status).toBe(200);
    expect(second.text).toBe(page);
    expect(third.status).toBe(429);
  });
});
