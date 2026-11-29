import http from "node:http";
import os from "node:os";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { makeTempDataDir } from "./helpers.js";

function lanAddress(): string {
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      const family = entry.family as string | number;
      if (entry.internal) continue;
      if (family === "IPv4" || family === 4) return entry.address;
    }
  }
  throw new Error("This machine has no non-loopback IPv4 address to connect from.");
}

function raw(
  host: string,
  port: number,
  method: string,
  path: string,
  hostHeader: string,
  body = "",
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port,
        method,
        path,
        headers: {
          Host: hostHeader,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json: Record<string, unknown> = {};
          try {
            json = JSON.parse(text) as Record<string, unknown>;
          } catch {
            json = {};
          }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

const TOKEN_CALLS: { method: string; path: string; body?: string }[] = [
  { method: "POST", path: "/api/tokens", body: JSON.stringify({ name: "remote", scope: "read-write" }) },
  { method: "GET", path: "/api/tokens" },
  { method: "DELETE", path: "/api/tokens/not-an-id" },
  { method: "POST", path: "/api/tokens/not-an-id/delete", body: "{}" },
  { method: "POST", path: "/api/tokens/clear-revoked", body: "{}" },
  { method: "GET", path: "/api/sync/status" },
  { method: "POST", path: "/api/sync/client-id", body: JSON.stringify({ clientId: "Iv1.abcdefgh" }) },
  { method: "POST", path: "/api/sync/device/start", body: "{}" },
  { method: "POST", path: "/api/sync/connect", body: "{}" },
  { method: "POST", path: "/api/sync/disable", body: JSON.stringify({ confirm: true }) },
];

describe("local credential routes", () => {
  let cleanup = async () => {};

  afterEach(async () => {
    await cleanup();
  });

  it("rejects a non-loopback peer even when Host is 127.0.0.1, and allows loopback", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const app = createApp({ mode: "production", port: 8787, bindHosts: ["0.0.0.0"] });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "0.0.0.0", () => resolve());
    });
    const address = server.address() as AddressInfo;
    const close = () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    const previous = cleanup;
    cleanup = async () => {
      await close();
      await previous();
    };
    const spoofedHost = "127.0.0.1:8787";
    const peer = lanAddress();

    for (const call of TOKEN_CALLS) {
      const denied = await raw(peer, address.port, call.method, call.path, spoofedHost, call.body ?? "");
      expect(denied.status, `${call.method} ${call.path}`).toBe(403);
      expect(denied.json.code, `${call.method} ${call.path}`).toBe("local_only");
      expect(String(denied.json.error)).toContain("machine that runs NerdGram");
    }

    const health = await raw(peer, address.port, "GET", "/api/health", spoofedHost);
    expect(health.status).toBe(200);

    const created = await raw(
      "127.0.0.1",
      address.port,
      "POST",
      "/api/tokens",
      spoofedHost,
      JSON.stringify({ name: "local", scope: "read" }),
    );
    expect(created.status).toBe(201);
    expect(String(created.json.token)).toMatch(/^ng_/);
  });
});
