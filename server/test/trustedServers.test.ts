import fs from "node:fs";
import https from "node:https";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import git from "isomorphic-git/http/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { main } from "../src/cli.js";
import { loadTrusted, trustedFile, trustedStatus, unloadTrusted } from "../src/https/trusted.js";
import { makeCertificates, type TestCertificates } from "./certificates.js";
import { captureConsole, makeTempDataDir } from "./helpers.js";

let certs: TestCertificates;
let root = "";
const outside: https.Server[] = [];
const address: Record<string, string> = {};

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-trust-"));
  certs = makeCertificates(root);
  certs.issue("git");
  const selfSigned = (name: string, ...more: string[]) => {
    certs.openssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", `${name}.key`);
    certs.openssl("req", "-x509", "-new", "-key", `${name}.key`, "-sha256", "-subj", `/CN=${name}`, "-out", `${name}.crt`, ...more);
  };
  selfSigned("alone", "-days", "20", "-addext", "subjectAltName=DNS:localhost", "-addext", "basicConstraints=critical,CA:FALSE");
  selfSigned("wrongname", "-days", "20", "-addext", "subjectAltName=DNS:elsewhere.example");
  for (const name of ["git", "alone", "wrongname"]) {
    const server = https.createServer({ key: certs.read(`${name}.key`), cert: certs.read(`${name}.crt`) }, (_req, res) => res.end("ok"));
    await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
    outside.push(server);
    address[name] = `https://localhost:${(server.address() as AddressInfo).port}/`;
  }
});

afterAll(async () => {
  for (const server of outside) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  fs.rmSync(root, { recursive: true, force: true });
});

/** The two ways NerdGram connects out: fetch, and the HTTP client of Git sync. */
async function reach(name: string): Promise<string[]> {
  const url = address[name]!;
  const viaFetch = await fetch(url).then(
    async (res) => res.text(),
    (err: Error & { cause?: { code?: string } }) => err.cause?.code ?? err.message,
  );
  const viaGit = await git.request({ url, method: "GET", headers: {} }).then(
    async (res) => {
      const chunks: Uint8Array[] = [];
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) chunks.push(chunk);
      return Buffer.concat(chunks).toString();
    },
    (err: { code?: string }) => err.code ?? "failed",
  );
  return [viaFetch, viaGit];
}

describe("trusted servers", () => {
  let temp: Awaited<ReturnType<typeof makeTempDataDir>>;
  let before: Record<string, string | undefined> = {};
  let output: ReturnType<typeof captureConsole>;
  let app: ReturnType<typeof createApp>;
  const ENV = ["NERDGRAM_INSTANCE_FILE", "NERDGRAM_INSTALL"];

  beforeEach(async () => {
    before = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
    for (const name of ENV) delete process.env[name];
    temp = await makeTempDataDir();
    process.env.NERDGRAM_INSTANCE_FILE = path.join(root, "own", "instance.json");
    output = captureConsole();
    app = createApp();
    loadTrusted();
  });

  afterEach(async () => {
    unloadTrusted();
    output.restore();
    fs.rmSync(path.join(root, "own"), { recursive: true, force: true });
    for (const name of ENV) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
    await temp.cleanup();
  });

  const send = (where: string, file: Buffer | string) =>
    request(app).post(`/api/trusted-servers${where}`).set("Host", "127.0.0.1").send({ certificate: Buffer.from(file).toString("base64") });
  const drop = (id: string) => request(app).delete(`/api/trusted-servers/${id}`).set("Host", "127.0.0.1").set("Content-Type", "application/json");

  it("trusts what an added authority signed, at once, and stops at once when it is removed", async () => {
    expect((await reach("git")).every((answer) => /CERT|VERIFY/.test(answer))).toBe(true);
    const added = await send("", certs.read("ca.crt"));
    expect(added.status).toBe(200);
    expect(added.body.added).toMatchObject([{ subject: "Lab ca", authority: true, expired: false }]);
    expect(await reach("git")).toEqual(["ok", "ok"]);
    // A second round uses kept connections and finished TLS sessions.
    expect(await reach("git")).toEqual(["ok", "ok"]);
    // Nothing else is trusted with it.
    expect((await reach("alone")).join()).not.toContain("ok");

    const removed = await drop(added.body.added[0].id);
    expect(removed.body).toMatchObject({ certificates: [], restartNeeded: false, removed: { subject: "Lab ca" } });
    expect((await reach("git")).every((answer) => /CERT|VERIFY/.test(answer))).toBe(true);
    expect((await drop(added.body.added[0].id)).status).toBe(404);
  });

  it("trusts one self-signed server, and still checks the server name", async () => {
    expect((await send("", certs.read("alone.crt"))).body.added).toMatchObject([{ subject: "alone", authority: false }]);
    expect(await reach("alone")).toEqual(["ok", "ok"]);
    await send("", certs.read("wrongname.crt"));
    expect(await reach("wrongname")).toEqual(["ERR_TLS_CERT_ALTNAME_INVALID", "ERR_TLS_CERT_ALTNAME_INVALID"]);
  });

  it("reads DER and P7B files, and keeps the list for the next start", async () => {
    certs.openssl("x509", "-in", "alone.crt", "-outform", "DER", "-out", "alone.cer");
    certs.openssl("crl2pkcs7", "-nocrl", "-certfile", "ca.crt", "-outform", "DER", "-out", "ca.p7b");
    expect((await send("", certs.read("alone.cer"))).status).toBe(200);
    expect((await send("", certs.read("ca.p7b"))).status).toBe(200);
    expect(trustedFile()).toBe(path.join(root, "own", "trusted-servers.json"));
    unloadTrusted();
    expect((await reach("git")).join()).not.toContain("ok");
    loadTrusted();
    expect(await reach("git")).toEqual(["ok", "ok"]);
    expect(trustedStatus().certificates.map((item) => item.subject)).toEqual(["alone", "Lab ca"]);
  });

  it("checks a file without changing anything, and refuses one that cannot work", async () => {
    expect((await send("/check", certs.read("ca.crt"))).body.certificates).toHaveLength(1);
    expect(trustedStatus().certificates).toEqual([]);
    const leaf = await send("", certs.read("git.crt"));
    expect(leaf.status).toBe(400);
    expect(leaf.body.error).toBe("Lab ca signed this certificate. Add the certificate of Lab ca instead, or a file that also holds it.");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 365 * 86_400_000);
    expect((await send("", certs.read("ca.crt"))).body.error).toContain("The certificate expired on");
    clock.mockRestore();
    expect((await send("", certs.read("ca.key"))).status).toBe(400);
    expect((await send("", "not a certificate")).status).toBe(400);
    expect((await send("", "")).body.error).toBe("Choose a certificate file.");
    await send("", certs.read("ca.crt"));
    expect((await send("", certs.read("ca.crt"))).status).toBe(409);
    // A chain keeps the authority, not the certificate of the server.
    await drop(trustedStatus().certificates[0]!.id);
    const chain = await send("", Buffer.concat([certs.read("git.crt"), certs.read("ca.crt")]));
    expect(chain.body.added.map((item: { subject: string }) => item.subject)).toEqual(["Lab ca"]);
  });

  it("starts with a damaged list, says so, and keeps the damaged file", async () => {
    fs.mkdirSync(path.join(root, "own"), { recursive: true });
    fs.writeFileSync(trustedFile(), "{");
    loadTrusted();
    expect(trustedStatus()).toMatchObject({ certificates: [], problem: expect.stringContaining("damaged") });
    await send("", certs.read("ca.crt"));
    expect(trustedStatus().problem).toBeNull();
    expect(fs.readFileSync(`${trustedFile()}.damaged`, "utf8")).toBe("{");
  });

  it("keeps the list on the volume in a container", () => {
    delete process.env.NERDGRAM_INSTANCE_FILE;
    process.env.NERDGRAM_INSTALL = "docker";
    expect(trustedFile()).toBe(path.join(temp.dir, ".meta", "trusted-servers.json"));
  });

  it("lets only this machine change the list", async () => {
    const far = await request(app).post("/api/trusted-servers").set("Host", "127.0.0.1").set("X-Forwarded-For", "10.0.0.9").send({ certificate: "AAAA" });
    expect(far.status).toBe(403);
    expect(far.body).toMatchObject({ code: "local_only", error: expect.stringContaining("nerdgram trust add") });
    const seen = await request(app).get("/api/trusted-servers").set("Host", "127.0.0.1").set("X-Forwarded-For", "10.0.0.9");
    expect(seen.body.local).toBe(false);
  });

  it("works from the command line", async () => {
    const server: Server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    let out = "";
    let err = "";
    const run = async (args: string[], stdin?: string) => {
      out = "";
      err = "";
      return main(["trust", ...args, "--url", url], { stdout: (text: string) => void (out += text), stderr: (text: string) => void (err += text), env: {}, stdin } as never);
    };
    try {
      expect(await run(["list"])).toBe(0);
      expect(out).toContain("No certificates were added");
      expect(await run(["add", certs.file("ca.crt")])).toBe(0);
      expect(out).toContain("every server this authority signed");
      expect(out).toContain("Nothing was changed");
      expect(trustedStatus().certificates).toEqual([]);
      expect(await run(["add", "-", "--yes"], certs.read("alone.crt").toString())).toBe(0);
      expect(out).toContain("Trusted now, with no restart");
      const { fingerprint } = trustedStatus().certificates[0]!;
      expect(await run(["remove", fingerprint])).toBe(0);
      expect(out).toBe("Removed alone.\n");
      expect(await run(["remove", "abc"])).not.toBe(0);
      expect(await run(["add", path.join(root, "missing.crt")])).not.toBe(0);
      expect(err).toContain("ENOENT");
      expect(err).not.toContain(" at ");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
