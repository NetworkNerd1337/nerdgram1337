import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import type { Request } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isBackedUp } from "../src/backup/backups.js";
import { main } from "../src/cli.js";
import { savedCertificateFile, stopHttps } from "../src/https/state.js";
import { closeServers, startServer } from "../src/listen.js";
import { listNonLoopbackInterfaceAddresses } from "../src/listenHost.js";
import { isOwnAddressRequest } from "../src/security.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";

const lan = () => {
  const found = listNonLoopbackInterfaceAddresses().find((address) => !address.includes(":"));
  if (!found) throw new Error("This test needs a network address on this machine. It does not use the internet.");
  return found;
};

describe("a request from this computer's own network address", () => {
  type Given = { from?: string; to?: string; port?: number; secure?: boolean; headers?: Record<string, string>; docker?: boolean; origins?: string[] };
  const own = ({ from = "192.168.1.10", to = "192.168.1.10", port = 8787, secure = false, headers = {}, docker = false, origins = [] }: Given = {}) =>
    isOwnAddressRequest(
      { secure, headers: { host: `192.168.1.10:${port}`, ...headers }, socket: { remoteAddress: from, localAddress: to, localPort: port } } as unknown as Request,
      { docker, extraOrigins: origins },
    );

  it("counts when it was opened by that address", () => {
    expect(own()).toBe(true);
    expect(own({ headers: { origin: "http://192.168.1.10:8787" } })).toBe(true);
    expect(own({ secure: true, headers: { origin: "https://192.168.1.10:8787" } })).toBe(true);
    // A server on :: sees IPv4 in an IPv6 wrapper.
    expect(own({ from: "::ffff:192.168.1.10", to: "::ffff:192.168.1.10" })).toBe(true);
    expect(own({ from: "fd00::10", to: "fd00:0::10", headers: { host: "[fd00::10]:8787" } })).toBe(true);
    expect(own({ secure: true, port: 443, headers: { host: "192.168.1.10", origin: "https://192.168.1.10" } })).toBe(true);
    expect(own({ origins: ["https://nerdgram.example:8787"] })).toBe(true);
  });

  it("does not count for anything else", () => {
    const cases: Record<string, Given> = {
      "another computer": { from: "192.168.1.20" },
      "another address of this computer": { from: "10.0.0.5" },
      "loopback, which has its own rule": { from: "127.0.0.1", to: "127.0.0.1", headers: { host: "127.0.0.1:8787" } },
      "a proxy that says so": { headers: { "x-forwarded-for": "192.168.1.20" } },
      "a proxy on another port": { origins: ["https://nerdgram.example"] },
      "another name in Host": { headers: { host: "nerdgram.example:8787" } },
      "loopback in Host": { headers: { host: "127.0.0.1:8787" } },
      "a port forwarder on another port": { headers: { host: "192.168.1.10:80" } },
      "a Host without the port": { headers: { host: "192.168.1.10" } },
      "a Host that hides another": { headers: { host: "192.168.1.10:8787@evil.example" } },
      "a page from another site": { headers: { origin: "http://evil.example" } },
      "an opaque origin": { headers: { origin: "null" } },
      "the wrong scheme": { secure: true, headers: { origin: "http://192.168.1.10:8787" } },
      "a link-local zone": { from: "fe80::1%eth0", to: "fe80::1%eth0", headers: { host: "[fe80::1]:8787" } },
      "a container": { docker: true },
    };
    for (const [name, given] of Object.entries(cases)) expect(own(given), name).toBe(false);
  });
});

describe("where HTTPS and trusted servers can be changed", () => {
  let temp: Awaited<ReturnType<typeof makeTempDataDir>>;
  let home = "";
  let servers: Server[] = [];
  let output: ReturnType<typeof captureConsole>;

  beforeEach(async () => {
    temp = await makeTempDataDir();
    home = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-places-"));
    for (const name of ["NERDGRAM_TLS_CERT", "NERDGRAM_TLS_KEY", "NERDGRAM_TLS_CA", "NERDGRAM_TLS_PFX", "NERDGRAM_TLS_PASSPHRASE_FILE", "NERDGRAM_HTTPS", "HOST", "NERDGRAM_ALLOWED_HOSTS", "NERDGRAM_CORS_ORIGINS", "NERDGRAM_LOOPBACK_PUBLISH"]) vi.stubEnv(name, undefined);
    vi.stubEnv("NERDGRAM_INSTANCE_FILE", path.join(home, "instance.json"));
    vi.stubEnv("NERDGRAM_INSTALL", "git");
    output = captureConsole();
  });
  afterEach(async () => {
    await closeServers(servers);
    servers = [];
    stopHttps();
    output.restore();
    vi.unstubAllEnvs();
    fs.rmSync(home, { recursive: true, force: true });
    await temp.cleanup();
  });

  const start = async (host?: string) => {
    if (host) vi.stubEnv("HOST", host);
    servers = await startServer({ port: 0, mode: "production" });
    return (servers[0]!.address() as AddressInfo).port;
  };
  const restart = async (host: string) => {
    await closeServers(servers);
    return start(host);
  };
  // The certificate signs itself, so trusting it checks that it names the address too.
  const trusted = () => {
    const mounted = process.env.NERDGRAM_TLS_CERT;
    if (mounted) return fs.readFileSync(mounted);
    const saved = JSON.parse(fs.readFileSync(savedCertificateFile(), "utf8")) as { certificate: string };
    return Buffer.from(saved.certificate, "base64");
  };
  const call = (scheme: "http" | "https", host: string, port: number, method: string, target: string, body?: unknown, extra: { from?: string; headers?: Record<string, string> } = {}) =>
    new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
      const req = (scheme === "https" ? https : http).request(
        { host, port, method, path: target, agent: false, ca: scheme === "https" ? trusted() : undefined, localAddress: extra.from, headers: { "Content-Type": "application/json", ...extra.headers } },
        (res) => {
          let text = "";
          res.on("data", (part) => (text += String(part)));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: (text.startsWith("{") ? JSON.parse(text) : {}) as Record<string, unknown> }));
        },
      );
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });

  it("turns HTTPS on at 127.0.0.1, moves to the network address, and manages it from there", async () => {
    const address = lan();
    let port = await start();
    const made = await call("http", "127.0.0.1", port, "POST", "/api/https/generate", { names: [address, "nerdgram.example"], keySize: 2048 });
    // This computer's address is chosen in Address and port. Only the name needs a variable.
    expect(made.body).toMatchObject({ active: true, needsAddress: [address], needsAllowing: ["nerdgram.example"] });

    port = await restart(address);
    const origin = { Origin: `https://${address}:${port}` };
    expect((await call("https", address, port, "GET", "/api/https")).body).toMatchObject({ active: true, local: true, needsAddress: [] });
    expect((await call("https", address, port, "GET", "/api/trusted-servers")).body).toMatchObject({ local: true });
    expect((await call("https", address, port, "POST", "/api/https/generate", {}, { headers: origin })).body).toMatchObject({ active: true, certificate: { names: expect.arrayContaining([address]) } });

    // Everything else that is only for this machine keeps its rule.
    expect((await call("https", address, port, "GET", "/api/tokens")).body).toMatchObject({ code: "local_only" });
    expect((await call("https", address, port, "POST", "/api/sync/client-id", { clientId: "Iv1.abcdefgh" })).body).toMatchObject({ code: "local_only" });
    expect((await call("https", address, port, "GET", "/api/version")).body).toMatchObject({ isLocalPeer: false });

    // Another address stands in for another computer.
    for (const extra of [{ from: "127.0.0.1" }, { headers: { "X-Forwarded-For": "10.0.0.9" } }]) {
      expect((await call("https", address, port, "GET", "/api/https", undefined, extra)).body).toMatchObject({ local: false });
      for (const [method, target] of [["POST", "/api/https/generate"], ["DELETE", "/api/https"], ["POST", "/api/trusted-servers"]] as const) {
        expect((await call("https", address, port, method, target, {}, extra)).body, `${method} ${target}`).toMatchObject({ code: "local_only" });
      }
    }
    expect((await call("https", address, port, "DELETE", "/api/https", undefined, { headers: origin })).body).toMatchObject({ active: false });
  });

  describe("in a container", () => {
    const container = () => {
      vi.stubEnv("NERDGRAM_INSTALL", "docker");
      vi.stubEnv("NERDGRAM_INSTANCE_FILE", undefined);
      vi.stubEnv("NERDGRAM_LOOPBACK_PUBLISH", "1");
    };
    /** What Docker passes on: a network address, with the Host that was typed on the host. */
    const published = (scheme: "http" | "https", port: number, method: string, target: string, body?: unknown, headers: Record<string, string> = {}) =>
      call(scheme, lan(), port, method, target, body, { headers: { Host: `127.0.0.1:${port}`, ...headers } });

    it("keeps the certificate on the volume, for its own user only, and out of Git sync and backups", async () => {
      container();
      const address = lan();
      let port = await start("0.0.0.0");
      const made = await published("http", port, "POST", "/api/https/generate", { names: [address], keySize: 2048 }, { Origin: `http://127.0.0.1:${port}` });
      expect(made.body).toMatchObject({ active: true, docker: true, local: true, source: "settings" });
      const file = path.join(temp.dir, ".meta", "https", "certificate.json");
      expect(savedCertificateFile()).toBe(file);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700);
      expect(isBackedUp(".meta/https/certificate.json")).toBe(false);
      expect(isBackedUp(".meta/https/request.json")).toBe(false);
      expect((await published("https", port, "GET", "/api/file?path=.meta/https/certificate.json")).status).toBe(400);
      expect((await published("http", port, "GET", "/api/https")).status).toBe(403);

      // A new container on a network address. Nothing but the volume is left.
      vi.stubEnv("NERDGRAM_ALLOWED_HOSTS", address);
      port = await restart("0.0.0.0");
      vi.stubEnv("NERDGRAM_CORS_ORIGINS", `https://${address}:${port}`);
      expect((await call("https", address, port, "GET", "/api/https")).body).toMatchObject({ active: true, local: false });
      for (const Host of [`${address}:${port}`, `127.0.0.1:${port}`]) {
        expect((await call("https", address, port, "DELETE", "/api/https", undefined, { headers: { Host } })).body).toMatchObject({ code: "local_only" });
      }
      const seen = (await call("https", "127.0.0.1", port, "GET", "/api/https")).body;
      expect(seen).toMatchObject({ local: true, suggestedNames: [address] });
    });

    it("says which address to open next, and suggests none of the container's own", async () => {
      container();
      const port = await start("0.0.0.0");
      expect((await published("http", port, "GET", "/api/https")).body).toMatchObject({ suggestedNames: [] });
      const made = await published("http", port, "POST", "/api/https/generate", { names: ["198.51.100.7", "nerdgram.example"], keySize: 2048 });
      expect(made.body).toMatchObject({ needsAddress: ["198.51.100.7"], needsAllowing: ["nerdgram.example"] });
    });

    it("leaves the choice to mounted files when they are set", async () => {
      container();
      const port = await start("0.0.0.0");
      await published("http", port, "POST", "/api/https/generate", { names: [lan()], keySize: 2048 });
      const saved = JSON.parse(fs.readFileSync(savedCertificateFile(), "utf8")) as { certificate: string; key: string };
      for (const name of ["certificate", "key"] as const) fs.writeFileSync(path.join(home, name), Buffer.from(saved[name], "base64"));
      vi.stubEnv("NERDGRAM_TLS_CERT", path.join(home, "certificate"));
      vi.stubEnv("NERDGRAM_TLS_KEY", path.join(home, "key"));
      const second = await restart("0.0.0.0");
      expect((await published("https", second, "GET", "/api/https")).body).toMatchObject({ source: "environment" });
      expect((await published("https", second, "DELETE", "/api/https")).body.error).toMatch(/NERDGRAM_TLS_/);
    });

    it("is managed from the command line", async () => {
      container();
      const port = await start("0.0.0.0");
      let out = "";
      let err = "";
      const run = async (...args: string[]) => {
        out = "";
        err = "";
        return main(["https", ...args, "--url", `http://127.0.0.1:${port}`], { stdout: (text: string) => void (out += text), stderr: (text: string) => void (err += text), env: {} } as never);
      };
      expect(await run("status")).toBe(0);
      expect(out).toContain("HTTPS is off");
      expect(await run("renew")).not.toBe(0);
      expect(await run("make", "198.51.100.7,nerdgram.example", "lab.example", "--key-size", "2048", "--auto-renew")).toBe(0);
      expect(out).toMatch(/Works for: {3}198\.51\.100\.7, nerdgram\.example, lab\.example, localhost/);
      expect(out).toContain("automatic, on");
      expect(await run("renew")).toBe(0);
      expect(out).toMatch(/Renewed[\s\S]*198\.51\.100\.7/);
      expect(await run("auto-renew", "off")).toBe(0);
      expect(out).toContain("by hand");
      expect(await run("off", "--auto-renew")).not.toBe(0);
      expect(await run("nope")).not.toBe(0);

      // One that NerdGram did not make is not deleted without a yes.
      const saved = JSON.parse(fs.readFileSync(savedCertificateFile(), "utf8")) as { certificate: string; key: string };
      expect((await call("https", "127.0.0.1", port, "POST", "/api/https", { certificate: saved.certificate, key: saved.key, ca: saved.certificate })).status).toBe(200);
      for (const command of ["off", "make"]) {
        expect(await run(command)).not.toBe(0);
        expect(err).toContain("--yes");
      }
      expect(await run("off", "--yes")).toBe(0);
      expect(out).toContain("HTTPS is off");
      expect(fs.existsSync(savedCertificateFile())).toBe(false);
    });
  });
});
