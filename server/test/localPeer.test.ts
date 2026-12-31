import http from "node:http";
import os from "node:os";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { makeTempDataDir } from "./helpers.js";
import { emptyConfig, saveConfig } from "../src/sync/configStore.js";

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
  extra: Record<string, string> = {},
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
          ...extra,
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
  { method: "POST", path: "/api/sync/client-id", body: JSON.stringify({ clientId: "Iv1.abcdefgh" }) },
  { method: "POST", path: "/api/sync/device/start", body: "{}" },
  { method: "POST", path: "/api/sync/disable", body: JSON.stringify({ confirm: true }) },
];

function spellings(path: string): string[] {
  const splitAt = path.indexOf("/", 1);
  const rest = path.slice(splitAt + 1);
  const encoded = `${path.slice(0, splitAt + 1)}%${rest.charCodeAt(0).toString(16)}${rest.slice(1)}`;
  const doubled = `${path.slice(0, splitAt + 1)}/${rest}`;
  const mixed = `${path.slice(0, 5)}${path.charAt(5).toUpperCase()}${path.slice(6)}`;
  return [path.toUpperCase(), mixed, `${path}/`, doubled, encoded, `${path}%2F`];
}

function leaked(json: Record<string, unknown>): boolean {
  if (typeof json.token === "string" && json.token.startsWith("ng_")) return true;
  if (Array.isArray(json.tokens)) return true;
  const text = JSON.stringify(json);
  return /ghp_|github_pat_|deviceCode|device_code/.test(text);
}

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
      expect(leaked(denied.json), `${call.method} ${call.path}`).toBe(false);
      for (const path of spellings(call.path)) {
        const variant = await raw(peer, address.port, call.method, path, spoofedHost, call.body ?? "");
        expect(leaked(variant.json), `${call.method} ${path} ${variant.status}`).toBe(false);
        expect([403, 404], `${call.method} ${path}`).toContain(variant.status);
      }
    }

    for (const path of ["/api/sync/status", "/api/sync/status/", "/API/SYNC/STATUS"]) {
      const status = await raw(peer, address.port, "GET", path, spoofedHost);
      expect(status.status, path).toBe(200);
      expect(leaked(status.json), path).toBe(false);
      const device = status.json.device as { userCode?: string } | null;
      expect(device?.userCode ?? "").toBe("");
    }

    const health = await raw(peer, address.port, "GET", "/api/health", spoofedHost);
    expect(health.status).toBe(200);

    const connect = await raw(peer, address.port, "POST", "/api/sync/connect", spoofedHost, "{}");
    expect(connect.status).toBe(401);
    expect(connect.json.code).toBe("not_connected");
    expect(leaked(connect.json)).toBe(false);
    for (const path of spellings("/api/sync/connect")) {
      const variant = await raw(peer, address.port, "POST", path, spoofedHost, "{}");
      expect(leaked(variant.json), `${path} ${variant.status}`).toBe(false);
      expect(variant.json.code, path).not.toBe("local_only");
    }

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

  it("tells a non-local caller it is not local, and limits repository connect", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const app = createApp({ mode: "production", port: 8787, bindHosts: ["0.0.0.0"] });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "0.0.0.0", () => resolve());
    });
    const address = server.address() as AddressInfo;
    const previous = cleanup;
    cleanup = async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await previous();
    };
    const spoofedHost = "127.0.0.1:8787";
    const peer = lanAddress();

    const version = await raw(peer, address.port, "GET", "/api/version", spoofedHost);
    expect(version.status).toBe(200);
    expect(version.json.isLocalPeer).toBe(false);
    expect(JSON.stringify(version.json)).not.toMatch(/ghp_|github_pat_|ng_/);

    const localVersion = await raw("127.0.0.1", address.port, "GET", "/api/version", spoofedHost);
    expect(localVersion.json.isLocalPeer).toBe(true);

    const pub = await raw(peer, address.port, "POST", "/api/sync/connect", spoofedHost, JSON.stringify({ private: false }));
    expect(pub.status).toBe(403);
    expect(pub.json.code).toBe("local_only");
    expect(String(pub.json.error)).toMatch(/private/);

    for (const path of ["/API/SYNC/CONNECT", "/api/sync/connect/", "/api/Sync/connect"]) {
      const variant = await raw(peer, address.port, "POST", path, spoofedHost, JSON.stringify({ private: false }));
      expect(variant.status, path).toBe(403);
      expect(variant.json.code, path).toBe("local_only");
    }

    const config = emptyConfig();
    config.repo = "diagrams";
    config.owner = "octocat";
    await saveConfig(config);

    const switched = await raw(
      peer,
      address.port,
      "POST",
      "/api/sync/connect",
      spoofedHost,
      JSON.stringify({ name: "other" }),
    );
    expect(switched.status).toBe(403);
    expect(switched.json.code).toBe("local_only");
    expect(String(switched.json.error)).toContain("diagrams");

    const same = await raw(
      peer,
      address.port,
      "POST",
      "/API/SYNC/CONNECT/",
      spoofedHost,
      JSON.stringify({ name: "Diagrams" }),
    );
    expect(same.status).toBe(401);
    expect(same.json.code).toBe("not_connected");

    const localSwitch = await raw(
      "127.0.0.1",
      address.port,
      "POST",
      "/api/sync/connect",
      spoofedHost,
      JSON.stringify({ name: "other", private: false }),
    );
    expect(localSwitch.json.code).not.toBe("local_only");
    expect(localSwitch.status).toBe(401);
  });
});

describe("a reverse proxy on the same machine", () => {
  it("does not make the people behind it local", async () => {
    const temp = await makeTempDataDir();
    const app = createApp({
      mode: "production",
      port: 8787,
      bindHosts: ["127.0.0.1"],
      allowedHosts: ["nerdgram.example"],
      allowedOrigins: ["https://nerdgram.example"],
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    const create = async (headers: Record<string, string>) => {
      const response = await new Promise<number>((resolve, reject) => {
        const req = http.request(
          { host: "127.0.0.1", port, path: "/api/tokens", method: "POST", headers: { "Content-Type": "application/json", ...headers } },
          (res) => {
            res.resume();
            res.on("end", () => resolve(res.statusCode ?? 0));
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify({ name: "proxy", scope: "read" }));
      });
      return response;
    };
    try {
      const Host = "127.0.0.1:8787";
      expect(await create({ Host })).toBe(201);
      expect(await create({ Host, Origin: "http://127.0.0.1:8787" })).toBe(201);
      expect(await create({ Host: "nerdgram.example" })).toBe(403);
      expect(await create({ Host, Origin: "https://nerdgram.example" })).toBe(403);
      for (const name of ["X-Forwarded-For", "X-Forwarded-Proto", "X-Forwarded-Host", "X-Real-IP", "Forwarded", "Via"]) {
        expect(await create({ Host, [name]: "10.0.0.9" }), name).toBe(403);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await temp.cleanup();
    }
  });
});

describe("a container published on 127.0.0.1 only", () => {
  const HOST = "127.0.0.1:8788";
  let stop = async () => {};

  afterEach(async () => {
    vi.unstubAllEnvs();
    await stop();
  });

  /** Connects from this machine's network address, as Docker's bridge does. */
  async function start(env: { setting?: string; install?: string; allowedHosts?: string } = {}) {
    vi.stubEnv("NERDGRAM_LOOPBACK_PUBLISH", env.setting ?? "1");
    vi.stubEnv("NERDGRAM_INSTALL", env.install ?? "docker");
    vi.stubEnv("NERDGRAM_ALLOWED_HOSTS", env.allowedHosts ?? "");
    const temp = await makeTempDataDir();
    // startServer always allows the addresses it finds, which in a container are the container's own.
    const app = createApp({ mode: "production", port: 8788, bindHosts: ["0.0.0.0"], allowedHosts: [lanAddress()] });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", () => resolve()));
    stop = async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await temp.cleanup();
    };
    const { port } = server.address() as AddressInfo;
    return (method: string, path: string, body = "", headers: Record<string, string> = {}) =>
      raw(lanAddress(), port, method, path, HOST, body, headers);
  }

  const saveId = JSON.stringify({ clientId: "Iv1.abcdefgh" });

  it("opens the Git sync steps and the trusted servers to that browser, and nothing else", async () => {
    const call = await start();
    const version = await call("GET", "/api/version");
    expect([version.json.isSyncLocal, version.json.isLocalPeer]).toEqual([true, false]);
    expect((await call("POST", "/api/sync/client-id", saveId, { Origin: `http://${HOST}` })).status).toBe(200);
    // Past the local check: there is no sign-in yet.
    expect((await call("POST", "/api/sync/connect", JSON.stringify({ private: false }))).json.code).toBe("not_connected");
    expect((await call("POST", "/api/sync/disable", JSON.stringify({ confirm: true }))).json.code).not.toBe("local_only");

    // Past the local check too: this certificate is not in the list, and the file holds none.
    expect((await call("GET", "/api/trusted-servers")).json).toMatchObject({ local: true, docker: true });
    expect((await call("DELETE", "/api/trusted-servers/00")).json.code).toBe("not_found");
    expect((await call("POST", "/api/trusted-servers", JSON.stringify({ certificate: "" }))).json.code).toBe("invalid");

    expect((await call("POST", "/api/tokens", JSON.stringify({ name: "x", scope: "read" }))).json.code).toBe("local_only");
    expect((await call("POST", "/api/backups/folders", JSON.stringify({ typed: "/" }))).json.code).toBe("local_only");
    expect((await call("GET", "/api/https")).json.local).toBe(false);
  });

  it("still refuses a proxy and another Host or Origin", async () => {
    const call = await start();
    for (const headers of [{ "X-Forwarded-For": "10.0.0.9" }, { Via: "proxy" }, { Host: `${lanAddress()}:8788` }, { Origin: "http://evil.example" }] as Record<string, string>[]) {
      const denied = await call("POST", "/api/sync/client-id", saveId, headers);
      expect(denied.status, JSON.stringify(headers)).toBe(403);
      expect((await call("DELETE", "/api/trusted-servers/00", "", headers)).status, JSON.stringify(headers)).toBe(403);
    }
  });

  it.each([
    ["the setting is off", { setting: "" }],
    ["the setting is not 1", { setting: "0" }],
    ["a network address is allowed", { allowedHosts: "192.0.2.10" }],
    ["it is not a container", { install: "git" }],
  ])("stays closed when %s", async (_name, env) => {
    const call = await start(env);
    expect((await call("GET", "/api/version")).json.isSyncLocal).toBe(false);
    expect((await call("POST", "/api/sync/client-id", saveId)).json.code).toBe("local_only");
    expect((await call("GET", "/api/trusted-servers")).json.local).toBe(false);
    expect((await call("DELETE", "/api/trusted-servers/00")).json.code).toBe("local_only");
  });
});
