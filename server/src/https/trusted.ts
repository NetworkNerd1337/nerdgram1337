import type { X509Certificate } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import tls from "node:tls";
import { identityStaysOffVolume, instanceFilePath } from "../instanceConfig.js";
import { getDataRoot } from "../paths.js";
import { httpFail } from "../storage.js";
import { parseOne } from "./asn1.js";
import { dateProblem, infoOf, readCertificates, signsItself } from "./certificate.js";

/**
 * Certificates of other servers, added to the ones Node already trusts. They
 * decide who NerdGram believes when it connects out. They have nothing to do
 * with the certificate NerdGram shows to browsers.
 */
export type TrustedCertificate = {
  /** The SHA-256 fingerprint, in lower case and without colons. */
  id: string;
  subject: string;
  issuer: string;
  fingerprint: string;
  validTo: string;
  expired: boolean;
  /** An authority can vouch for any server. Otherwise it is good only for the server that uses it. */
  authority: boolean;
};

export type TrustedStatus = {
  /** False on a Node.js too old to change this while it runs. */
  supported: boolean;
  certificates: TrustedCertificate[];
  /** Why the saved list could not be read. */
  problem: string | null;
  /** A removed certificate may still be trusted until NerdGram starts again. */
  restartNeeded: boolean;
};

const MAX_CERTIFICATES = 100;

let trusted: X509Certificate[] = [];
let problem: string | null = null;
let restartNeeded = false;
/** What Node trusted before NerdGram added anything, with NODE_EXTRA_CA_CERTS. */
let original: string[] | null = null;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Beside this install's own settings. A container keeps those outside the
 * volume, where a new container would lose the list, so there it is under
 * `.meta`, which Git sync and backups leave out.
 */
export function trustedFile(): string {
  if (identityStaysOffVolume() && !process.env.NERDGRAM_INSTANCE_FILE?.trim()) {
    return path.join(getDataRoot(), ".meta", TRUSTED_FILE_NAME);
  }
  return path.join(path.dirname(instanceFilePath()), TRUSTED_FILE_NAME);
}

export const TRUSTED_FILE_NAME = "trusted-servers.json";

function supported(): boolean {
  return typeof tls.setDefaultCACertificates === "function" && typeof tls.getCACertificates === "function";
}

function idOf(cert: X509Certificate): string {
  return cert.fingerprint256.replaceAll(":", "").toLowerCase();
}

/** A root from before version 3 has no field that says it is an authority, and still counts as one. */
function isAuthority(cert: X509Certificate): boolean {
  if (cert.ca) return true;
  const body = parseOne(parseOne(cert.raw).content);
  return body.content[0] !== 0xa0;
}

function describe(cert: X509Certificate, now = Date.now()): TrustedCertificate {
  const info = infoOf(cert);
  return {
    id: idOf(cert),
    subject: info.subject,
    issuer: info.issuer,
    fingerprint: info.fingerprint,
    validTo: info.validTo,
    expired: Date.parse(info.validTo) < now,
    authority: isAuthority(cert),
  };
}

/**
 * Node keeps open connections and finished TLS sessions, and a resumed session
 * is not checked again. Without this, a removed certificate stays trusted.
 */
function forgetConnections(): boolean {
  try {
    const before = https.globalAgent;
    https.globalAgent = new https.Agent(before.options);
    before.destroy();
    // fetch keeps its own connections. They are reachable only through this symbol, once fetch has been used.
    for (const symbol of Object.getOwnPropertySymbols(globalThis)) {
      if (!symbol.description?.startsWith("undici.globalDispatcher.")) continue;
      const store = globalThis as unknown as Record<symbol, { constructor: new () => object; close?: () => Promise<void> }>;
      const dispatcher = store[symbol]!;
      const fresh = new dispatcher.constructor();
      Object.defineProperty(globalThis, symbol, { value: fresh, writable: true, enumerable: false, configurable: false });
      void dispatcher.close?.().catch(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

function apply(removed: boolean): void {
  if (!supported()) return;
  if (original === null) {
    if (trusted.length === 0) return;
    original = tls.getCACertificates("default");
  }
  tls.setDefaultCACertificates([...original, ...trusted.map((cert) => cert.toString())]);
  // Adding needs none of this, and a sync that is running keeps its connection.
  if (removed && !forgetConnections()) restartNeeded = true;
}

/** Read the saved list. A damaged one is reported and never stops startup, because nothing more is trusted then. */
export function loadTrusted(): void {
  trusted = [];
  problem = null;
  restartNeeded = false;
  let text: string;
  try {
    text = fs.readFileSync(trustedFile(), "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") problem = `The list of trusted servers could not be read (${code ?? "error"}). None of them is trusted now.`;
    if (problem) console.error(problem);
    apply(true);
    return;
  }
  try {
    const value = JSON.parse(text) as { certificates?: unknown };
    if (!Array.isArray(value.certificates)) throw new Error("shape");
    trusted = value.certificates.flatMap((item) => readCertificates(Buffer.from(String(item)), "saved"));
  } catch {
    trusted = [];
    problem = "The list of trusted servers is damaged, so none of them is trusted now. Add them again.";
    console.error(problem);
  }
  apply(true);
}

/** Back to what Node trusts by itself. */
export function unloadTrusted(): void {
  trusted = [];
  problem = null;
  restartNeeded = false;
  if (original) apply(true);
  original = null;
}

export function trustedStatus(): TrustedStatus {
  return { supported: supported(), certificates: trusted.map((cert) => describe(cert)), problem, restartNeeded };
}

function assertSupported(): void {
  if (supported()) return;
  throw httpFail(409, "This Node.js cannot add certificates while it runs. Update to Node.js 22.19, 24.5, or later, or set NODE_EXTRA_CA_CERTS instead.", "unsupported");
}

/** The certificates in a file that can be trusted, or a plain reason why there are none. */
function usable(file: Buffer): X509Certificate[] {
  const all = readCertificates(file, "certificate");
  const roots = all.filter(signsItself);
  if (roots.length === 0) {
    const issuer = infoOf(all.at(-1)!).issuer;
    throw httpFail(400, `${issuer} signed this certificate. Add the certificate of ${issuer} instead, or a file that also holds it.`, "certificate");
  }
  for (const root of roots) {
    const reason = dateProblem(infoOf(root));
    if (reason) throw httpFail(400, reason, "certificate");
  }
  // Intermediates help when a server forgets to send them. Another server's own certificate adds nothing.
  const kept = [...roots, ...all.filter((item) => item.ca && !roots.includes(item))];
  return [...new Map(kept.map((item) => [idOf(item), item])).values()];
}

const MAX_FILE_BYTES = 256 * 1024;

export function readTrustedUpload(body: Record<string, unknown>): Buffer {
  const value = body.certificate;
  if (typeof value !== "string" || !value || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw httpFail(400, "Choose a certificate file.", "invalid");
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.length > MAX_FILE_BYTES) throw httpFail(400, "The file is too large to be a certificate.", "invalid");
  return bytes;
}

/** Say what a file holds. Changes nothing. */
export function previewTrusted(file: Buffer): TrustedCertificate[] {
  assertSupported();
  return usable(file).map((cert) => describe(cert));
}

async function save(next: readonly X509Certificate[]): Promise<void> {
  const file = trustedFile();
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(temporary, `${JSON.stringify({ schemaVersion: 1, certificates: next.map((cert) => cert.toString()) }, null, 2)}\n`, { mode: 0o600 });
    if (problem) await fs.promises.rename(file, `${file}.damaged`).catch(() => undefined);
    await fs.promises.rename(temporary, file);
  } catch (err) {
    await fs.promises.rm(temporary, { force: true }).catch(() => undefined);
    throw httpFail(500, `The list could not be saved (${(err as NodeJS.ErrnoException).code ?? "error"}). Nothing changed.`, "storage");
  }
}

/** One change at a time, so two of them cannot each save a list without the other. */
function change<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

export function addTrusted(file: Buffer): Promise<TrustedCertificate[]> {
  return change(async () => {
    assertSupported();
    const known = new Set(trusted.map(idOf));
    const fresh = usable(file).filter((cert) => !known.has(idOf(cert)));
    if (fresh.length === 0) throw httpFail(409, "NerdGram already trusts this certificate.", "exists");
    const next = [...trusted, ...fresh];
    if (next.length > MAX_CERTIFICATES) throw httpFail(400, `NerdGram keeps up to ${MAX_CERTIFICATES} of these certificates. Remove some first.`, "invalid");
    await save(next);
    trusted = next;
    problem = null;
    apply(false);
    const added = fresh.map((cert) => describe(cert));
    console.log(`Trusted servers: added ${added.map((item) => item.subject).join(", ")}.`);
    return added;
  });
}

export function removeTrusted(id: string): Promise<TrustedCertificate> {
  return change(async () => {
    const found = trusted.find((cert) => idOf(cert) === id.replaceAll(":", "").toLowerCase());
    if (!found) throw httpFail(404, "That certificate is not in the list.", "not_found");
    const next = trusted.filter((cert) => cert !== found);
    await save(next);
    trusted = next;
    apply(true);
    const removed = describe(found);
    console.log(`Trusted servers: removed ${removed.subject}.`);
    return removed;
  });
}
