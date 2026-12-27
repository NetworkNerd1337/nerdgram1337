import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { Server } from "node:http";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dateProblem, expiresSoon, loadCertificate, namesCover } from "../src/https/certificate.js";
import { localCertificatePath, localFetch } from "../src/https/localFetch.js";
import { checkRenewal, httpsStatus, stopHttps } from "../src/https/state.js";
import { closeServers, startServer } from "../src/listen.js";
import { buildAllowedOrigins } from "../src/security.js";
import { makeCertificates, type TestCertificates } from "./certificates.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";

let certs: TestCertificates;
let root = "";

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-tls-"));
  certs = makeCertificates(root);
  certs.issue("server");
  certs.issue("renewed");
  certs.issue("nonames", { names: "" });
  certs.issue("client", { usage: "clientAuth" });
});

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("certificate checks", () => {
  const pem = (name: string, ca = "ca") => ({
    certificate: certs.read(`${name}.crt`),
    key: certs.read(`${name}.key`),
    ca: certs.read(`${ca}.crt`),
  });

  it("reads PEM files, a PFX, and Windows DER files", () => {
    const loaded = loadCertificate(pem("server"));
    expect(loaded.info).toMatchObject({
      subject: "server",
      issuer: "Lab ca",
      names: ["localhost", "nerdgram.example", "127.0.0.1", "::1"],
      selfSigned: false,
    });
    // The root is not sent. Clients already have it.
    expect(String(loaded.options.cert).match(/BEGIN CERTIFICATE/g)).toHaveLength(1);
    expect(loaded.publicChain.match(/BEGIN CERTIFICATE/g)).toHaveLength(2);
    expect(loaded.publicChain).not.toContain("PRIVATE");

    const pfx = loadCertificate({ pfx: certs.read("server.pfx"), passphrase: "lab", ca: certs.read("ca.crt") });
    expect(pfx.info.fingerprint).toBe(loaded.info.fingerprint);

    certs.openssl("x509", "-in", "server.crt", "-outform", "DER", "-out", "server.cer");
    certs.openssl("x509", "-in", "ca.crt", "-outform", "DER", "-out", "ca.cer");
    const der = loadCertificate({ certificate: certs.read("server.cer"), key: certs.read("server.key"), ca: certs.read("ca.cer") });
    expect(der.info.fingerprint).toBe(loaded.info.fingerprint);
  });

  it("opens a key with a password, and says when the password is missing or wrong", () => {
    certs.openssl("pkcs8", "-topk8", "-in", "server.key", "-passout", "pass:lab", "-out", "locked.key");
    const files = { ...pem("server"), key: certs.read("locked.key") };
    expect(() => loadCertificate(files)).toThrow(/has a password/);
    expect(() => loadCertificate({ ...files, passphrase: "wrong" })).toThrow(/Check its password/);
    expect(loadCertificate({ ...files, passphrase: "lab" }).info.subject).toBe("server");
    expect(() => loadCertificate({ pfx: certs.read("server.pfx"), passphrase: "wrong" })).toThrow(/Check its password/);
  });

  it("explains each kind of wrong file", () => {
    expect(() => loadCertificate({ ...pem("server"), key: certs.read("renewed.key") })).toThrow(/does not belong/);
    expect(() => loadCertificate(pem("server", "other"))).toThrow(/did not sign/);
    expect(() => loadCertificate({ ...pem("server"), ca: certs.read("renewed.crt") })).toThrow(/did not sign/);
    expect(() => loadCertificate(pem("nonames"))).toThrow(/Subject Alternative Name/);
    expect(() => loadCertificate(pem("client"))).toThrow(/not for a server/);
    expect(() => loadCertificate({ ...pem("server"), certificate: certs.read("server.key") })).toThrow(/holds a private key/);
    expect(() => loadCertificate({ ...pem("server"), certificate: certs.read("server.csr") })).toThrow(/signing request/);
    expect(() => loadCertificate({ ...pem("server"), certificate: Buffer.from("hello") })).toThrow(/not a certificate/);
    expect(() => loadCertificate({ certificate: certs.read("server.crt") })).toThrow(/Choose the private key/);
    expect(() => loadCertificate({ pfx: Buffer.from("hello") })).toThrow(/PFX file is not one/);
  });

  it("checks dates and names", () => {
    const { info } = loadCertificate(pem("server"));
    expect(dateProblem(info)).toBeNull();
    expect(dateProblem(info, Date.parse(info.validTo) + 1000)).toMatch(/expired on/);
    expect(dateProblem(info, Date.parse(info.validFrom) - 1000)).toMatch(/not valid until/);
    expect(expiresSoon(info)).toBe(true);
    expect(namesCover(info.names, "nerdgram.example:8787")).toBe(true);
    expect(namesCover(info.names, "[::1]:8787")).toBe(true);
    expect(namesCover(["*.lab.example"], "a.lab.example")).toBe(true);
    expect(namesCover(["*.lab.example"], "a.b.lab.example")).toBe(false);
  });
});

type Answer = { status: number; headers: http.IncomingHttpHeaders; body: string };

function send(
  scheme: "http" | "https",
  port: number,
  options: { path?: string; method?: string; headers?: Record<string, string>; body?: string; ca?: Buffer } = {},
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const client = scheme === "https" ? https : http;
    const req = client.request(
      {
        host: "127.0.0.1",
        port,
        path: options.path ?? "/api/health",
        method: options.method ?? "GET",
        headers: options.headers,
        agent: false,
        ca: options.ca ?? certs.read("ca.crt"),
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (part: string) => (body += part));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on("error", reject);
    req.end(options.body);
  });
}

describe("HTTPS server", () => {
  const ENV = [
    "NERDGRAM_TLS_CERT", "NERDGRAM_TLS_KEY", "NERDGRAM_TLS_CA", "NERDGRAM_TLS_PFX",
    "NERDGRAM_TLS_PASSPHRASE_FILE", "NERDGRAM_HTTPS", "NERDGRAM_INSTANCE_FILE", "HOST",
  ];
  let before: Record<string, string | undefined> = {};
  let temp: Awaited<ReturnType<typeof makeTempDataDir>>;
  let own = "";
  let servers: Server[] = [];
  let output: ReturnType<typeof captureConsole>;

  beforeEach(async () => {
    before = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
    for (const name of ENV) delete process.env[name];
    temp = await makeTempDataDir();
    own = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-own-"));
    process.env.NERDGRAM_INSTANCE_FILE = path.join(own, "instance.json");
    output = captureConsole();
  });

  afterEach(async () => {
    await closeServers(servers);
    servers = [];
    stopHttps();
    output.restore();
    for (const name of ENV) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
    fs.rmSync(own, { recursive: true, force: true });
    await temp.cleanup();
  });

  const useFiles = (name = "server") => {
    for (const ext of ["crt", "key"]) fs.copyFileSync(certs.file(`${name}.${ext}`), path.join(own, `live.${ext}`));
    process.env.NERDGRAM_TLS_CERT = path.join(own, "live.crt");
    process.env.NERDGRAM_TLS_KEY = path.join(own, "live.key");
    process.env.NERDGRAM_TLS_CA = certs.file("ca.crt");
  };
  const start = async () => {
    servers = await startServer({ port: 0, mode: "production" });
    return (servers[0]!.address() as AddressInfo).port;
  };

  it("stays on plain HTTP with no certificate", async () => {
    const port = await start();
    expect((await send("http", port)).status).toBe(200);
    await expect(send("https", port)).rejects.toThrow();
    expect(fs.existsSync(localCertificatePath(port))).toBe(false);
    const status = JSON.parse((await send("http", port, { path: "/api/https" })).body) as Record<string, unknown>;
    expect(status).toMatchObject({ active: false, source: null, certificate: null, local: true });
  });

  it("serves everything over HTTPS and refuses clear text", async () => {
    useFiles();
    const port = await start();
    expect((await send("https", port)).status).toBe(200);

    for (const [method, target] of [["GET", "/api/health"], ["POST", "/api/tokens"], ["GET", "/api/v1/diagrams"], ["POST", "/mcp"], ["GET", "/API/health"]] as const) {
      const refused = await send("http", port, { method, path: target, headers: { "Content-Type": "application/json", Authorization: "Bearer ng_x" } });
      expect(refused.status, `${method} ${target}`).toBe(403);
      expect(JSON.parse(refused.body), `${method} ${target}`).toMatchObject({ code: "https_required" });
      expect(refused.headers.connection).toBe("close");
    }

    const page = await send("http", port, { path: "/settings?a=1", headers: { Host: `localhost:${port}` } });
    expect(page.status).toBe(307);
    expect(page.headers.location).toBe(`https://localhost:${port}/settings?a=1`);
    const foreign = await send("http", port, { path: "/", headers: { Host: "evil.example" } });
    expect(foreign.status).toBe(403);
    expect(foreign.headers.location).toBeUndefined();

    const text = [...output.logs, ...output.errors].join("\n");
    expect(text).toContain(`listening on https://127.0.0.1:${port}`);
    expect(text).toContain("Clear text is refused");
    expect(text).not.toContain("PRIVATE");
  });

  it("accepts saves only from its https address", async () => {
    useFiles();
    const port = await start();
    const save = (origin: string) =>
      send("https", port, {
        method: "POST",
        path: "/api/tokens",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ name: "x", scope: "read" }),
      });
    expect((await save(`http://127.0.0.1:${port}`)).status).toBe(403);
    expect((await save(`https://127.0.0.1:${port}`)).status).toBe(201);
  });

  it("does not stop on noise, a silent connection, or a refused handshake", async () => {
    useFiles();
    const port = await start();
    const silent = net.connect(port, "127.0.0.1");
    await new Promise((resolve) => silent.once("connect", resolve));
    const noise = net.connect(port, "127.0.0.1");
    noise.on("error", () => undefined);
    noise.end(Buffer.from([0x16, 0x03, 0x01, 0xff, 0xff, 0x00, 0x01]));
    await expect(send("https", port, { ca: certs.read("other.crt") })).rejects.toThrow();
    expect((await send("https", port)).status).toBe(200);
    silent.destroy();
  });

  it("loads a renewed certificate, and keeps the working one when the renewal is wrong", async () => {
    useFiles();
    const port = await start();
    const first = httpsStatus().certificate!.fingerprint;

    fs.copyFileSync(certs.file("renewed.crt"), path.join(own, "live.crt"));
    checkRenewal();
    expect(httpsStatus().renewalProblem).toMatch(/does not belong/);
    expect(httpsStatus().certificate!.fingerprint).toBe(first);
    expect((await send("https", port)).status).toBe(200);

    fs.copyFileSync(certs.file("renewed.key"), path.join(own, "live.key"));
    checkRenewal();
    expect(httpsStatus()).toMatchObject({ renewalProblem: null, certificate: { subject: "renewed" } });
    const seen = await new Promise<string>((resolve, reject) => {
      const req = https.get({ host: "127.0.0.1", port, path: "/api/health", agent: false, ca: certs.read("ca.crt") }, (res) => {
        resolve((res.socket as import("node:tls").TLSSocket).getPeerX509Certificate()!.fingerprint256);
        res.resume();
      });
      req.on("error", reject);
    });
    expect(seen).toBe(httpsStatus().certificate!.fingerprint);
  });

  it("does not start, and does not fall back to clear text, when the certificate cannot be used", async () => {
    useFiles();
    process.env.NERDGRAM_TLS_KEY = certs.file("renewed.key");
    await expect(start()).rejects.toThrow(/did not start.*does not belong.*NERDGRAM_HTTPS=off/s);
    process.env.NERDGRAM_TLS_KEY = path.join(own, "missing.key");
    await expect(start()).rejects.toThrow(/private key file could not be read \(ENOENT\)/);
    delete process.env.NERDGRAM_TLS_CERT;
    await expect(start()).rejects.toThrow(/only partly set up/);
    process.env.NERDGRAM_HTTPS = "off";
    const port = await start();
    expect((await send("http", port)).status).toBe(200);
    expect(httpsStatus().disabled).toBe("environment");
  });

  it("serves a PFX with a password file", async () => {
    fs.writeFileSync(path.join(own, "pass"), "lab\n");
    process.env.NERDGRAM_TLS_PFX = certs.file("server.pfx");
    process.env.NERDGRAM_TLS_PASSPHRASE_FILE = path.join(own, "pass");
    const port = await start();
    expect((await send("https", port)).status).toBe(200);
  });

  it("lets local commands reach it, and only it", async () => {
    certs.issue("lan", { names: "DNS:nerdgram.example" });
    useFiles("lan");
    const port = await start();
    // The certificate does not name 127.0.0.1, so an ordinary client refuses it.
    await expect(send("https", port)).rejects.toThrow();
    const health = await localFetch(`http://127.0.0.1:${port}/api/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true });
    const token = await localFetch(`http://localhost:${port}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "cli", scope: "read" }),
    });
    expect(token.status).toBe(201);

    const published = localCertificatePath(port);
    expect(fs.readFileSync(published, "utf8")).not.toContain("PRIVATE");
    fs.writeFileSync(published, certs.read("server.crt"));
    await expect(localFetch(`http://127.0.0.1:${port}/api/health`)).rejects.toThrow();
    stopHttps();
    expect(fs.existsSync(published)).toBe(false);
  });
});

describe("origins over HTTPS", () => {
  it("moves this server's own addresses to https and leaves others alone", () => {
    const origins = buildAllowedOrigins({
      mode: "production",
      port: 8787,
      secure: true,
      extraHosts: ["10.0.0.5"],
      extraOrigins: ["http://nerdgram.example:8787", "http://tools.example:9000"],
    });
    expect([...origins].sort()).toEqual([
      "http://tools.example:9000",
      "https://10.0.0.5:8787",
      "https://127.0.0.1:8787",
      "https://[::1]:8787",
      "https://localhost:8787",
      "https://nerdgram.example:8787",
    ]);
  });
});
