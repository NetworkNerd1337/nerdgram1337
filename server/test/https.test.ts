import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { Server } from "node:http";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dateProblem, expiresSoon, loadCertificate, namesCover } from "../src/https/certificate.js";
import { localCertificatePath, localFetch } from "../src/https/localFetch.js";
import { generateCertificate, readGenerateRequest } from "../src/https/generate.js";
import { createRequest, deleteRequest, readRequestDetails } from "../src/https/request.js";
import { AUTO_RENEW_RETRY_MS, checkRenewal, EXPIRY_CHECK_MS, httpsExpiry, httpsStatus, removeCertificate, renewIfDue, setAutoRenew, stopHttps } from "../src/https/state.js";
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

  it("reads what other tools write: bundles, UTF-16, bare Base64, and older encryption", () => {
    const expected = loadCertificate(pem("server")).info.fingerprint;
    const seen = (material: Parameters<typeof loadCertificate>[0]) => loadCertificate(material).info.fingerprint;
    certs.openssl("crl2pkcs7", "-nocrl", "-certfile", "server.crt", "-certfile", "ca.crt", "-out", "chain.p7b");
    certs.openssl("crl2pkcs7", "-nocrl", "-certfile", "server.crt", "-certfile", "ca.crt", "-outform", "DER", "-out", "chain-der.p7b");
    for (const name of ["chain.p7b", "chain-der.p7b"]) {
      expect(seen({ ...pem("server"), certificate: certs.read(name), ca: certs.read(name) })).toBe(expected);
    }
    const text = certs.read("server.crt").toString("utf8");
    const utf16 = (value: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(value, "utf16le")]);
    expect(seen({ ...pem("server"), certificate: utf16(text), key: utf16(certs.read("server.key").toString("utf8")) })).toBe(expected);
    expect(seen({ ...pem("server"), certificate: Buffer.from(text.replace(/-----[^-]+-----/g, "")) })).toBe(expected);

    // The oldest forms: Windows and Keychain Access exports with RC2 and 3DES, and a key with DES.
    const legacy = ["-provider", "legacy", "-provider", "default"];
    certs.openssl("pkcs12", "-export", "-legacy", "-inkey", "server.key", "-in", "server.crt", "-certfile", "ca.crt", "-passout", "pass:lab", "-out", "old.pfx");
    certs.openssl("pkcs8", "-topk8", "-v1", "PBE-MD5-DES", ...legacy, "-in", "server.key", "-passout", "pass:lab", "-out", "old.key");
    expect(seen({ pfx: certs.read("old.pfx"), passphrase: "lab" })).toBe(expected);
    expect(seen({ ...pem("server"), key: certs.read("old.key"), passphrase: "lab" })).toBe(expected);
    expect(() => loadCertificate({ pfx: certs.read("old.pfx"), passphrase: "wrong" })).toThrow(/Check its password/);
    expect(() => loadCertificate({ pfx: certs.read("old.pfx") })).toThrow(/has a password/);
    expect(() => loadCertificate({ ...pem("server"), certificate: certs.read("old.pfx") })).toThrow(/is a PFX/);
  });

  it("takes every key a browser can use, says when only some can, and refuses the rest", () => {
    const issue = (name: string, ...key: string[]) => {
      certs.openssl("genpkey", ...key, "-out", `${name}.key`);
      certs.openssl("req", "-new", "-key", `${name}.key`, "-subj", `/CN=${name}`, "-out", `${name}.csr`);
      certs.openssl("x509", "-req", "-in", `${name}.csr`, "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "20", "-extfile", "server.ext", "-out", `${name}.crt`);
      return pem(name);
    };
    const rsa = (bits: number) => ["-algorithm", "RSA", "-pkeyopt", `rsa_keygen_bits:${bits}`];
    const ec = (curve: string) => ["-algorithm", "EC", "-pkeyopt", `ec_paramgen_curve:${curve}`];
    for (const [name, key] of [["rsa3072", rsa(3072)], ["rsa4096", rsa(4096)], ["p384", ec("P-384")]] as const) {
      expect(loadCertificate(issue(name, ...key)).info).toMatchObject({ subject: name, caution: null });
    }
    expect(loadCertificate(issue("p521", ...ec("P-521"))).info.caution).toContain("secp521r1");
    expect(loadCertificate(issue("ed", "-algorithm", "ED25519")).info.caution).toContain("ED25519");
    expect(() => loadCertificate(issue("rsa1024", ...rsa(1024)))).toThrow(/1024-bit/);
    expect(() => loadCertificate(issue("k1", ...ec("secp256k1")))).toThrow(/secp256k1/);
  }, 30_000);

  it("makes a self-signed certificate that OpenSSL accepts, for each key size", async () => {
    for (const size of [2048, 3072, 4096] as const) {
      const made = await generateCertificate(["nerdgram.example", "*.lab.example", "10.0.0.5", "fd00::1:2", "::ffff:10.1.2.3"], size);
      const { info } = loadCertificate(made);
      expect(info).toMatchObject({ subject: "NerdGram", selfSigned: true, caution: null });
      expect(info.names).toEqual(["nerdgram.example", "*.lab.example", "10.0.0.5", "fd00::1:2", "::ffff:a01:203", "localhost", "127.0.0.1", "::1"]);
      expect(Math.round((Date.parse(info.validTo) - Date.now()) / 86_400_000)).toBe(730);
      fs.writeFileSync(certs.file("made.crt"), made.certificate!);
      expect(made.certificate!.toString()).not.toContain("PRIVATE");
      certs.openssl("verify", "-x509_strict", "-purpose", "sslserver", "-verify_hostname", "nerdgram.example", "-CAfile", "made.crt", "made.crt");
      certs.openssl("verify", "-verify_ip", "fd00::1:2", "-CAfile", "made.crt", "made.crt");
    }
  }, 60_000);

  it("refuses names and key sizes it cannot use", () => {
    expect(readGenerateRequest({ names: [" Nerdgram.Example ", "10.0.0.5"], keySize: 8192 })).toEqual({ names: ["nerdgram.example", "10.0.0.5"], keySize: 8192 });
    expect(readGenerateRequest({})).toEqual({});
    for (const body of [{ keySize: 1024 }, { keySize: "4096" }, { names: "a" }, { names: ["300.1.1.1"] }, { names: ["a b"] }, { names: [""] }, { names: [5] }, { names: ["fe80::1%eth0"] }, { names: Array(51).fill("a") }]) {
      expect(() => readGenerateRequest(body), JSON.stringify(body)).toThrow();
    }
  });

  it("refuses signing request details it cannot use, and adds no names", () => {
    expect(readRequestDetails({ names: ["A.example", "a.example"], organization: " Lab & Söhne ", city: "", country: "us" })).toEqual({
      names: ["a.example"], keySize: 4096, subject: { organization: "Lab & Söhne", country: "US" },
    });
    for (const body of [{}, { names: [] }, { names: ["a b"] }, { names: ["a"], country: "USA" }, { names: ["a"], organization: "x".repeat(65) }, { names: ["a"], city: "a\nb" }, { names: ["a"], state: 5 }, { names: ["a"], keySize: 1024 }]) {
      expect(() => readRequestDetails(body), JSON.stringify(body)).toThrow();
    }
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

  describe("Settings", () => {
    const b64 = (name: string) => certs.read(name).toString("base64");
    const files = (name = "server") => ({ certificate: b64(`${name}.crt`), key: b64(`${name}.key`), ca: b64("ca.crt") });
    const call = async (scheme: "http" | "https", port: number, method: string, target: string, body?: unknown, headers: Record<string, string> = {}) => {
      const answer = await send(scheme, port, {
        method,
        path: target,
        headers: { "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: answer.status, body: JSON.parse(answer.body) as Record<string, unknown>, text: answer.body };
    };
    const saved = () => path.join(own, "https", "certificate.json");

    it("checks an upload without using it, then turns HTTPS on, renews it, and turns it off with no restart", async () => {
      const port = await start();
      const checked = await call("http", port, "POST", "/api/https/check", files());
      expect(checked.body).toMatchObject({ certificate: { subject: "server" }, needsAllowing: ["nerdgram.example"] });
      expect(fs.existsSync(saved())).toBe(false);
      expect((await send("http", port)).status).toBe(200);

      const on = await call("http", port, "POST", "/api/https", files());
      expect(on.body).toMatchObject({ active: true, source: "settings", local: true });
      expect((await send("http", port)).status).toBe(403);
      expect((await send("https", port)).status).toBe(200);
      if (process.platform !== "win32") {
        expect(fs.statSync(saved()).mode & 0o777).toBe(0o600);
        expect(fs.statSync(path.dirname(saved())).mode & 0o777).toBe(0o700);
      }
      expect(fs.readdirSync(path.dirname(saved()))).toEqual(["certificate.json"]);

      const pfx = await call("https", port, "POST", "/api/https", { pfx: b64("renewed.pfx"), ca: b64("ca.crt"), passphrase: "lab" });
      expect(pfx.body).toMatchObject({ certificate: { subject: "renewed" } });
      checkRenewal();
      expect(httpsStatus().renewalProblem).toBeNull();

      const off = await call("https", port, "DELETE", "/api/https");
      expect(off.body).toMatchObject({ active: false, certificate: null });
      expect(fs.existsSync(saved())).toBe(false);
      expect((await send("http", port)).status).toBe(200);
      const said = [...output.logs, ...output.errors, checked.text, on.text, pfx.text].join("\n");
      expect(said).not.toContain("PRIVATE");
      expect(said).not.toContain(files().key);
    });

    it("makes its own certificate, and renews it the same way after a restart", async () => {
      let port = await start();
      expect((await send("http", port, { path: "/api/https/certificate" })).status).toBe(404);
      const made = await call("http", port, "POST", "/api/https/generate", { names: ["nerdgram.example"], keySize: 2048 });
      expect(made.body).toMatchObject({ active: true, source: "settings", generated: { keySize: 2048 }, certificate: { selfSigned: true }, needsAllowing: ["nerdgram.example"] });
      const first = httpsStatus().certificate!;
      const trusted = async () => {
        const file = await localFetch(`http://127.0.0.1:${port}/api/https/certificate`);
        expect(file.headers.get("content-disposition")).toContain("nerdgram.crt");
        return Buffer.from(await file.text());
      };
      const downloaded = await trusted();
      expect(downloaded.toString()).not.toContain("PRIVATE");
      expect((await send("https", port, { ca: downloaded })).status).toBe(200);
      expect((await send("http", port)).status).toBe(403);

      await closeServers(servers);
      port = await start();
      expect(httpsStatus().generated).toMatchObject({ keySize: 2048, autoRenew: false });
      const local = (body: unknown) =>
        localFetch(`http://127.0.0.1:${port}/api/https/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      expect((await local({})).status).toBe(200);
      const second = httpsStatus();
      expect(second.certificate!.fingerprint).not.toBe(first.fingerprint);
      expect(second).toMatchObject({ generated: { keySize: 2048 }, certificate: { names: first.names } });
      expect((await send("https", port, { ca: await trusted() })).status).toBe(200);

      // A renewal that cannot be saved leaves the working certificate alone.
      expect((await local({ names: ["bad name"] })).status).toBe(400);
      const folder = path.dirname(saved());
      fs.renameSync(folder, `${folder}-kept`);
      fs.writeFileSync(folder, "");
      expect((await local({})).status).toBeGreaterThanOrEqual(400);
      expect(httpsStatus().certificate!.fingerprint).toBe(second.certificate!.fingerprint);
      expect((await localFetch(`http://127.0.0.1:${port}/api/health`)).status).toBe(200);

      const said = [...output.logs, ...output.errors, made.text].join("\n");
      expect(said).not.toContain("PRIVATE");
    }, 30_000);

    /** One that NerdGram made long enough ago to have `left` days. */
    const saveAging = async (left: number, autoRenew: boolean) => {
      const made = await generateCertificate(["nerdgram.example"], 2048, Date.now() - (730 - left) * 86_400_000);
      const value = { schemaVersion: 1, certificate: made.certificate!.toString("base64"), key: made.key!.toString("base64"), generatedKeySize: 2048, autoRenew };
      fs.mkdirSync(path.dirname(saved()), { recursive: true });
      fs.writeFileSync(saved(), JSON.stringify(value));
    };
    /** Trusts the self-signed certificate in use, the way local commands do. */
    const ask = async (port: number, method: string, target: string, body?: unknown, headers: Record<string, string> = {}) => {
      const answer = await localFetch(`http://127.0.0.1:${port}${target}`, {
        method,
        headers: { "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: answer.status, body: (await answer.json()) as Record<string, unknown> };
    };
    const mark = () => httpsStatus().certificate!.fingerprint;

    it("renews its own certificate from 10 days before the end, only when asked to", async () => {
      await saveAging(9, false);
      let port = await start();
      const old = mark();
      await renewIfDue();
      expect(mark()).toBe(old);
      expect(httpsExpiry().warning).toMatchObject({ autoRenewFailed: false });

      // Turning it on inside the 10 days renews at once.
      const put = (body: unknown, headers: Record<string, string> = {}) => ask(port, "PUT", "/api/https/auto-renew", body, headers);
      expect((await put({ enabled: "yes" })).status).toBe(400);
      expect((await put({ enabled: true }, { "X-Forwarded-For": "10.0.0.9" })).status).toBe(403);
      expect((await put({ enabled: true })).body).toMatchObject({ generated: { autoRenew: true } });
      await vi.waitFor(() => expect(mark()).not.toBe(old), 20_000);
      const next = httpsStatus();
      expect(next).toMatchObject({ autoRenewProblem: null, generated: { keySize: 2048, autoRenew: true }, certificate: { names: ["nerdgram.example", "localhost", "127.0.0.1", "::1"] } });
      expect(next.certificate!.daysLeft).toBeGreaterThan(700);
      expect((await localFetch(`http://127.0.0.1:${port}/api/health`)).status).toBe(200);

      // Not before it is due, and still on after a restart and a renewal by hand.
      const end = Date.parse(next.certificate!.validTo);
      await renewIfDue(end - 10 * 86_400_000 - 1000);
      expect(mark()).toBe(next.certificate!.fingerprint);
      expect(httpsExpiry(end - 11 * 86_400_000).warning).toBeNull();
      await closeServers(servers);
      port = await start();
      expect((await ask(port, "POST", "/api/https/generate", {})).body).toMatchObject({ generated: { autoRenew: true } });
      expect((await put({ enabled: false })).body).toMatchObject({ generated: { autoRenew: false } });
      expect(JSON.parse(fs.readFileSync(saved(), "utf8"))).not.toHaveProperty("autoRenew");
      checkRenewal();
      expect(httpsStatus().renewalProblem).toBeNull();

      // An uploaded certificate cannot be renewed by NerdGram.
      expect((await ask(port, "POST", "/api/https", files())).status).toBe(200);
      expect((await put({ enabled: true })).status).toBe(409);
    }, 60_000);

    describe("signing request", () => {
      const pending = () => path.join(own, "https", "request.json");
      type Waiting = { id: string; csr: string | null; names: string[] };
      const make = async (port: number, body: Record<string, unknown> = {}) => {
        const made = await call(httpsStatus().active ? "https" : "http", port, "POST", "/api/https/request", { names: ["nerdgram.example", "10.0.0.5", "fd00:0::1:2"], keySize: 2048, ...body });
        expect(made.status, made.text).toBe(201);
        return { ...made, waiting: made.body.request as Waiting };
      };
      /** What an authority does: it reads only the CSR. */
      const signIt = (csr: string, name: string, names?: string) => {
        fs.writeFileSync(certs.file(`${name}.csr`), csr);
        const more = names ? ["-extfile", `${name}.ext`] : ["-copy_extensions", "copy"];
        if (names) fs.writeFileSync(certs.file(`${name}.ext`), `extendedKeyUsage=serverAuth\nsubjectAltName=${names}\n`);
        certs.openssl("x509", "-req", "-in", `${name}.csr`, "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-sha256", "-days", "20", ...more, "-out", `${name}.crt`);
        return { request: true, certificate: b64(`${name}.crt`), ca: b64("ca.crt") };
      };
      const said = () => [...output.logs, ...output.errors].join("\n");

      it("makes one that OpenSSL accepts, for each key size", async () => {
        await start();
        for (const keySize of [2048, 3072, 4096] as const) {
          await createRequest(readRequestDetails({ names: ["nerdgram.example", "10.0.0.5"], keySize, organization: "Söhne", city: "Lab City", state: "Lab", country: "US" }));
          const { id, csr } = JSON.parse(fs.readFileSync(pending(), "utf8")) as { id: string; csr: string };
          fs.writeFileSync(certs.file("ask.csr"), csr);
          const shown = execFileSync("openssl", ["req", "-in", certs.file("ask.csr"), "-verify", "-noout", "-text", "-nameopt", "utf8,sep_comma_plus"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
          expect(shown).toContain(`(${keySize} bit)`);
          expect(shown).toContain("C=US,ST=Lab,L=Lab City,O=Söhne,CN=nerdgram.example");
          expect(shown).toContain("DNS:nerdgram.example, IP Address:10.0.0.5");
          expect(shown).not.toContain("localhost");
          await deleteRequest(id);
        }
      }, 60_000);

      it("waits through a restart, then installs the signed certificate and deletes itself", async () => {
        let port = await start();
        const { waiting, text } = await make(port);
        expect(httpsStatus().active).toBe(false);
        if (process.platform !== "win32") expect(fs.statSync(pending()).mode & 0o777).toBe(0o600);
        expect((await call("http", port, "POST", "/api/https/request", { names: ["b.example"], keySize: 2048 })).body).toMatchObject({ code: "request_waiting" });

        await closeServers(servers);
        port = await start();
        const file = await send("http", port, { path: "/api/https/request" });
        expect(file.headers["content-disposition"]).toContain("nerdgram.csr");
        expect(file.body).toBe(waiting.csr);
        const key = (JSON.parse(fs.readFileSync(pending(), "utf8")) as { key: string }).key;

        const signed = signIt(file.body, "signed");
        const checked = await call("http", port, "POST", "/api/https/check", signed);
        expect(checked.body).toMatchObject({ certificate: { subject: "nerdgram.example", issuer: "Lab ca" }, missingNames: [], chainMissing: false });
        expect(fs.existsSync(saved())).toBe(false);
        const on = await call("http", port, "POST", "/api/https", signed);
        expect(on.body).toMatchObject({ active: true, source: "settings", generated: null, request: null });
        expect(fs.readdirSync(path.dirname(saved()))).toEqual(["certificate.json"]);
        expect((await localFetch(`http://127.0.0.1:${port}/api/health`)).status).toBe(200);
        expect((await localFetch(`http://127.0.0.1:${port}/api/https/request`)).status).toBe(404);

        const all = [said(), text, file.body, checked.text, on.text].join("\n");
        expect(all).not.toContain("PRIVATE");
        expect(all).not.toContain(key);
        await closeServers(servers);
        await start();
        expect(httpsStatus().active).toBe(true);
      }, 30_000);

      it("refuses a certificate from another request, and keeps waiting", async () => {
        const port = await start();
        const first = await make(port);
        const old = signIt(first.waiting.csr!, "older");
        const gone = await call("http", port, "DELETE", `/api/https/request/${first.waiting.id}`);
        expect(gone.body).toMatchObject({ request: null, active: false });
        expect(fs.existsSync(pending())).toBe(false);
        expect((await call("http", port, "POST", "/api/https", old)).status).toBe(404);

        const { waiting } = await make(port);
        const before = fs.readFileSync(pending(), "utf8");
        expect((await call("http", port, "DELETE", `/api/https/request/${first.waiting.id}`)).status).toBe(409);
        const good = signIt(waiting.csr!, "good");
        for (const [body, message] of [
          [old, /not made from the signing request/],
          [{ ...good, certificate: b64("good.csr") }, /signing request/],
          [{ ...good, ca: b64("other.crt") }, /did not sign/],
          [{ ...good, key: b64("server.key") }, /already has the private key/],
          [{ request: true }, /Choose the identity certificate/],
        ] as const) {
          for (const target of ["/api/https/check", "/api/https"]) {
            const answer = await call("http", port, "POST", target, body);
            expect(answer.status, String(message)).toBe(400);
            expect(answer.body.error).toMatch(message);
          }
        }
        expect(fs.readFileSync(pending(), "utf8")).toBe(before);
        expect(httpsStatus().active).toBe(false);

        // An authority may leave names out, and may send no chain.
        const { ca: _ca, ...fewer } = signIt(waiting.csr!, "fewer", "DNS:*.example");
        expect((await call("http", port, "POST", "/api/https/check", fewer)).body).toMatchObject({ missingNames: ["10.0.0.5", "fd00:0::1:2"], chainMissing: true });
      }, 30_000);

      it("does not touch the certificate in use, and finishes an interrupted install at the next start", async () => {
        let port = await start();
        await call("http", port, "POST", "/api/https", files());
        const used = fs.readFileSync(saved(), "utf8");
        const { waiting } = await make(port);
        await call("https", port, "DELETE", `/api/https/request/${waiting.id}`);
        expect(fs.readFileSync(saved(), "utf8")).toBe(used);

        const next = await make(port);
        const kept = fs.readFileSync(pending(), "utf8");
        expect((await call("https", port, "POST", "/api/https", signIt(next.waiting.csr!, "swap"))).status).toBe(200);
        expect(httpsStatus().certificate!.subject).toBe("nerdgram.example");
        // As if NerdGram stopped after it saved the certificate.
        await closeServers(servers);
        fs.writeFileSync(pending(), kept);
        port = await start();
        expect(fs.existsSync(pending())).toBe(false);
        expect(httpsStatus().active).toBe(true);

        // Turning HTTPS off leaves a waiting request alone.
        const ask = (method: string, target: string, body?: unknown) =>
          localFetch(`http://127.0.0.1:${port}${target}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
        expect((await ask("POST", "/api/https/request", { names: ["a.example"], keySize: 2048 })).status).toBe(201);
        expect(await (await ask("DELETE", "/api/https")).json()).toMatchObject({ active: false, request: { names: ["a.example"] } });
      }, 30_000);

      it("can be deleted when it is damaged, and never quotes the file", async () => {
        const port = await start();
        await make(port);
        fs.writeFileSync(pending(), '{"key":"SECRET');
        const status = await call("http", port, "GET", "/api/https");
        expect(status.body.request).toEqual({ id: "damaged", damaged: true });
        expect((await call("http", port, "GET", "/api/https/request")).status).toBe(409);
        expect(`${status.text}${said()}`).not.toContain("SECRET");
        expect((await call("http", port, "DELETE", "/api/https/request/damaged")).body.request).toBeNull();
      });

      it("is only for a person on this machine, and not where a key cannot be kept", async () => {
        const port = await start();
        const { waiting } = await make(port);
        const far = { "X-Forwarded-For": "10.0.0.9" };
        for (const [method, target] of [["POST", "/api/https/request"], ["GET", "/api/https/request"], ["DELETE", `/api/https/request/${waiting.id}`]] as const) {
          expect((await call("http", port, method, target, method === "POST" ? {} : undefined, far)).body, method).toMatchObject({ code: "local_only" });
        }
        expect((await call("http", port, "GET", "/api/https", undefined, far)).body.request).toMatchObject({ id: waiting.id, csr: null });

        process.env.NERDGRAM_INSTANCE_FILE = path.join(process.env.NERDGRAM_DATA_DIR!, "own", "instance.json");
        expect((await call("http", port, "GET", "/api/https")).body).toMatchObject({ canRequest: false, request: null });
        expect((await call("http", port, "POST", "/api/https/request", { names: ["a.example"], keySize: 2048 })).status).toBe(409);
        await closeServers(servers);
        useFiles();
        const second = await start();
        expect((await call("https", second, "POST", "/api/https/request", { names: ["a.example"], keySize: 2048 })).body.error).toMatch(/NERDGRAM_TLS_/);
      });
    });

    it("renews when it starts after the end, and does not undo a change made meanwhile", async () => {
      await saveAging(-3, true);
      await start();
      const old = mark();
      await vi.waitFor(() => expect(mark()).not.toBe(old), 20_000);
      await closeServers(servers);

      await saveAging(40, true);
      await start();
      // Turned off while the next one is being made.
      const renewal = renewIfDue(Date.parse(httpsStatus().generated!.renewsAt));
      await removeCertificate();
      await renewal;
      expect(httpsStatus().active).toBe(false);
      expect(fs.existsSync(saved())).toBe(false);
    }, 60_000);

    it("says why an automatic renewal failed, warns again, and tries again after an hour", async () => {
      await saveAging(40, true);
      await start();
      expect(httpsExpiry().warning).toBeNull();
      const folder = path.dirname(saved());
      const old = mark();
      const due = Date.parse(httpsStatus().generated!.renewsAt);
      fs.renameSync(folder, `${folder}-kept`);
      fs.writeFileSync(folder, "");
      await renewIfDue(due);
      expect(httpsStatus().autoRenewProblem).toMatch(/could not be saved/);
      expect(httpsStatus().autoRenewProblem).not.toContain(own);
      expect(httpsExpiry().warning).toMatchObject({ autoRenewFailed: true });
      expect(mark()).toBe(old);
      fs.rmSync(folder);
      fs.renameSync(`${folder}-kept`, folder);
      await renewIfDue(due + AUTO_RENEW_RETRY_MS - 1);
      expect(mark()).toBe(old);
      await renewIfDue(due + AUTO_RENEW_RETRY_MS);
      expect(mark()).not.toBe(old);
      expect(httpsStatus().autoRenewProblem).toBeNull();
      expect(httpsExpiry().warning).toBeNull();

      // A saved file that someone removed is not written again.
      fs.rmSync(saved());
      checkRenewal();
      await renewIfDue(Date.now() + 800 * 86_400_000);
      await expect(setAutoRenew(false)).rejects.toThrow(/did not change/);
      expect(fs.existsSync(saved())).toBe(false);
      expect(httpsExpiry(Date.parse(httpsStatus().certificate!.validTo) - 86_400_000).warning).toMatchObject({ autoRenewFailed: true });
    }, 60_000);

    it("keeps the expiry check for 12 hours, warns from 60 days, and checks again when the certificate changes", async () => {
      const port = await start();
      const ask = async (scheme: "http" | "https") => (await call(scheme, port, "GET", "/api/https/expiry")).body;
      expect(await ask("http")).toMatchObject({ warning: null, local: true });
      certs.issue("later", { days: 90 });
      await call("http", port, "POST", "/api/https", files("later"));
      const end = Date.parse(httpsStatus().certificate!.validTo);
      const day = 86_400_000;
      expect(httpsExpiry(end - 61 * day).warning).toBeNull();
      // Inside the 12 hours the first answer is kept, even past the edge.
      expect(httpsExpiry(end - 61 * day + EXPIRY_CHECK_MS - 1).warning).toBeNull();
      const due = httpsExpiry(end - 60 * day);
      expect(due.warning).toMatchObject({ daysLeft: 60, expired: false, source: "settings" });
      expect(httpsExpiry(end - 60 * day + 1000).checkedAt).toBe(due.checkedAt);
      expect(httpsExpiry(end - 60 * day + EXPIRY_CHECK_MS).checkedAt).not.toBe(due.checkedAt);
      expect(httpsExpiry(end + day).warning).toMatchObject({ daysLeft: 0, expired: true });

      await call("https", port, "POST", "/api/https", files("server"));
      expect(await ask("https")).toMatchObject({ warning: { daysLeft: 19, source: "settings" } });
      await call("https", port, "POST", "/api/https", files("later"));
      expect(await ask("https")).toMatchObject({ warning: null });
      const text = JSON.stringify(await call("https", port, "GET", "/api/https/expiry", undefined, { "X-Forwarded-For": "10.0.0.9" }));
      expect(text).toContain('\\"local\\":false');
    });

    it("uses the saved certificate after a restart, and stops when it is damaged", async () => {
      let port = await start();
      await call("http", port, "POST", "/api/https", files());
      await closeServers(servers);
      port = await start();
      expect((await send("https", port)).status).toBe(200);
      await closeServers(servers);
      fs.writeFileSync(saved(), '{"key":"SECRET');
      const failure = await start().then(() => "", (err: Error) => err.message);
      expect(failure).toMatch(/saved from Settings could not be read \(damaged\)/);
      expect(failure).not.toContain("SECRET");
    });

    it("changes nothing when the files are wrong", async () => {
      certs.issue("old", { days: 0 });
      const port = await start();
      for (const [body, message] of [
        [{ ...files(), key: b64("renewed.key") }, /does not belong/],
        [{ ...files(), ca: b64("other.crt") }, /did not sign/],
        [files("old"), /expired/],
        [{}, /Choose the identity certificate/],
        [{ ...files(), key: "not base64!" }, /did not arrive whole/],
        [{ ...files(), pfx: b64("server.pfx") }, /not both/],
        [{ certificate: Buffer.alloc(300_000).toString("base64") }, /too large/],
      ] as const) {
        const answer = await call("http", port, "POST", "/api/https", body);
        expect(answer.status, String(message)).toBe(400);
        expect(answer.body.error).toMatch(message);
      }
      expect(fs.existsSync(saved())).toBe(false);
      expect((await send("http", port)).status).toBe(200);
    });

    it("is only for a person on this machine, and not where files decide", async () => {
      const port = await start();
      for (const [method, target] of [["POST", "/api/https/check"], ["POST", "/api/https"], ["POST", "/api/https/generate"], ["DELETE", "/api/https"]] as const) {
        const answer = await call("http", port, method, target, files(), { "X-Forwarded-For": "10.0.0.9" });
        expect(answer.body, target).toMatchObject({ code: "local_only" });
      }
      const install = process.env.NERDGRAM_INSTALL;
      vi.stubEnv("NERDGRAM_INSTALL_HINT", "compose");
      process.env.NERDGRAM_INSTALL = "docker";
      try {
        expect((await call("http", port, "GET", "/api/https")).body).toMatchObject({ docker: true, dockerStart: "compose" });
        for (const target of ["/api/https", "/api/https/generate"]) expect((await call("http", port, "POST", target, files())).body).toMatchObject({ code: "https_unavailable" });
      } finally {
        if (install === undefined) delete process.env.NERDGRAM_INSTALL;
        else process.env.NERDGRAM_INSTALL = install;
        vi.unstubAllEnvs();
      }
      expect((await call("http", port, "GET", "/api/https")).body).toMatchObject({ docker: false, dockerStart: null });
      process.env.NERDGRAM_INSTANCE_FILE = path.join(process.env.NERDGRAM_DATA_DIR!, "own", "instance.json");
      const inside = await call("http", port, "POST", "/api/https", files());
      expect(inside.status).toBe(409);
      expect(inside.body.error).toMatch(/inside the diagram folder/);
      expect((await call("http", port, "POST", "/api/https/generate", {})).status).toBe(409);
      await closeServers(servers);
      useFiles();
      const second = await start();
      expect((await call("https", second, "DELETE", "/api/https")).body.error).toMatch(/NERDGRAM_TLS_/);
    });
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
