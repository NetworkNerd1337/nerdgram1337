import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type tls from "node:tls";
import { instanceFilePath } from "../instanceConfig.js";
import { getDataRoot } from "../paths.js";
import { httpFail } from "../storage.js";
import { detectInstallKind } from "../updates/installKind.js";
import {
  dateProblem,
  daysLeft,
  expiresSoon,
  loadCertificate,
  type CertificateInfo,
  type CertificateMaterial,
  type LoadedCertificate,
} from "./certificate.js";
import { DEFAULT_KEY_SIZE, generateCertificate, KEY_SIZES, LOCAL_NAMES, type GenerateRequest, type KeySize } from "./generate.js";
import { localCertificatePath } from "./localFetch.js";

/** `environment` is file paths in NERDGRAM_TLS_* variables. `settings` is files this install keeps. */
export type HttpsSource = "environment" | "settings";

export type HttpsStatus = {
  /** True when this server refuses clear text. */
  active: boolean;
  source: HttpsSource | null;
  certificate: (CertificateInfo & { expired: boolean; expiresSoon: boolean; daysLeft: number }) | null;
  /** Set when NerdGram made the certificate, so it can make the next one the same way. */
  generated: { keySize: KeySize } | null;
  /** A renewed file that could not be used. The earlier certificate still serves. */
  renewalProblem: string | null;
  /** NERDGRAM_HTTPS=off, or the development server. */
  disabled: "environment" | "development" | null;
};

/** What the dashboard warns about. The answer is kept, so a page refresh does not check again. */
export type HttpsExpiry = {
  checkedAt: string;
  /** Null when there is nothing to warn about. */
  warning: { fingerprint: string; validTo: string; daysLeft: number; expired: boolean; source: HttpsSource } | null;
};

/** `content` is what was read, kept to notice a change. */
type Active = { source: HttpsSource; loaded: LoadedCertificate; content: string; keySize: KeySize | null };

const RENEWAL_CHECK_MS = 60_000;
/** The same as the update check. */
export const EXPIRY_CHECK_MS = 12 * 60 * 60 * 1000;

let active: Active | null = null;
let renewalProblem: string | null = null;
let failedContent = "";
let expiry: HttpsExpiry | null = null;
let generating = false;
let disabled: HttpsStatus["disabled"] = null;
let port = 0;
let timer: NodeJS.Timeout | null = null;
const listeners = new Set<(options: tls.SecureContextOptions | null) => void>();

/** Called now and whenever the certificate changes. Null means clear text is allowed again. */
export function onHttpsChange(listener: (options: tls.SecureContextOptions | null) => void): () => void {
  listeners.add(listener);
  listener(active?.loaded.options ?? null);
  return () => listeners.delete(listener);
}

export function httpsActive(): boolean {
  return active !== null;
}

export function httpsScheme(): "http" | "https" {
  return active ? "https" : "http";
}

/**
 * The certificate from Settings is one file beside this install's instance
 * file, never in the diagram folder. One file means a crash cannot leave a new
 * certificate with an old key.
 */
export function savedCertificateFile(): string {
  return path.join(path.dirname(instanceFilePath()), "https", "certificate.json");
}

function env(name: string): string | null {
  return process.env[name]?.trim() || null;
}

type FileName = "certificate" | "key" | "ca" | "pfx" | "passphrase";
type Files = { source: "environment"; paths: Partial<Record<FileName, string>> } | { source: "settings"; saved: string };

/** The files to serve, or null when HTTPS is not set up. The environment wins over Settings. */
function configuredFiles(): Files | null {
  const certificate = env("NERDGRAM_TLS_CERT");
  const key = env("NERDGRAM_TLS_KEY");
  const pfx = env("NERDGRAM_TLS_PFX");
  const ca = env("NERDGRAM_TLS_CA") ?? undefined;
  const passphrase = env("NERDGRAM_TLS_PASSPHRASE_FILE") ?? undefined;
  if (pfx && (certificate || key)) {
    throw new Error("Set NERDGRAM_TLS_PFX, or NERDGRAM_TLS_CERT with NERDGRAM_TLS_KEY, not both.");
  }
  if (pfx) return { source: "environment", paths: { pfx, ca, passphrase } };
  if (certificate) return { source: "environment", paths: { certificate, key: key ?? undefined, ca, passphrase } };
  if (key || ca || passphrase) {
    throw new Error("HTTPS is only partly set up. Set NERDGRAM_TLS_CERT with NERDGRAM_TLS_KEY, or NERDGRAM_TLS_PFX.");
  }
  const saved = savedCertificateFile();
  return fs.existsSync(saved) ? { source: "settings", saved } : null;
}

const FILE_LABEL = {
  certificate: "identity certificate",
  key: "private key",
  ca: "CA certificate",
  pfx: "PFX",
  passphrase: "password",
} as const;

type Read = { material: CertificateMaterial; content: string; keySize: KeySize | null };

function readSaved(file: string): Read {
  try {
    const text = fs.readFileSync(file, "utf8");
    const value = JSON.parse(text) as Record<string, unknown>;
    const material: CertificateMaterial = {};
    for (const name of ["certificate", "key", "ca", "pfx"] as const) {
      const part = value[name];
      if (typeof part === "string") material[name] = Buffer.from(part, "base64");
    }
    if (typeof value.passphrase === "string") material.passphrase = value.passphrase;
    return { material, content: text, keySize: KEY_SIZES.find((size) => size === value.generatedKeySize) ?? null };
  } catch (err) {
    // A JSON error can quote the text it read, and that text holds the key.
    const code = (err as NodeJS.ErrnoException).code ?? "damaged";
    throw new Error(`The certificate saved from Settings could not be read (${code}).`);
  }
}

function readFiles(files: Files): Read {
  if (files.source === "settings") return readSaved(files.saved);
  let content = "";
  const material: CertificateMaterial = {};
  for (const name of Object.keys(FILE_LABEL) as (keyof typeof FILE_LABEL)[]) {
    const file = files.paths[name];
    if (!file) continue;
    let bytes: Buffer;
    try {
      bytes = fs.readFileSync(file);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "error";
      throw new Error(`The ${FILE_LABEL[name]} file could not be read (${code}). Check that it exists and that NerdGram may read it.`, { cause: err });
    }
    content += `${name}:${bytes.toString("base64")}\n`;
    if (name === "passphrase") material.passphrase = bytes.toString("utf8").replace(/\r?\n$/, "");
    else material[name] = bytes;
  }
  return { material, content, keySize: null };
}

/** Local commands and the Docker health check read this file to trust this server. It holds public certificates only. */
function writeLocalCertificate(): void {
  if (!port) return;
  const file = localCertificatePath(port);
  try {
    if (!active) {
      fs.rmSync(file, { force: true });
      return;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, active.loaded.publicChain, { mode: 0o644 });
  } catch (err) {
    console.error(
      `NerdGram could not update the file that local commands use to trust this server (${(err as NodeJS.ErrnoException).code ?? "error"}). The browser is not affected.`,
    );
  }
}

function publish(): void {
  expiry = null;
  writeLocalCertificate();
  for (const listener of listeners) listener(active?.loaded.options ?? null);
}

/**
 * Read the configured certificate. With none, clear text stays on. One that is
 * set up but cannot load throws, so a mistake never turns into clear text.
 */
export function startHttps(options: { development: boolean }): void {
  stopHttps();
  if (env("NERDGRAM_HTTPS")?.toLowerCase() === "off") {
    disabled = "environment";
    return;
  }
  if (options.development) {
    disabled = "development";
    return;
  }
  let files: Files | null = null;
  try {
    files = configuredFiles();
    if (!files) return;
    const { material, content, keySize } = readFiles(files);
    active = { source: files.source, loaded: loadCertificate(material), content, keySize };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(
      `NerdGram did not start, because HTTPS is set up and its certificate cannot be used. ${reason} Fix the files, or set NERDGRAM_HTTPS=off to start over plain HTTP.`,
      { cause: err },
    );
  }
  const problem = dateProblem(active.loaded.info);
  if (problem) console.error(`HTTPS: ${problem} NerdGram is still using it, and browsers will show a warning.`);
}

/** The port is known after the server binds. */
export function announceHttps(listenPort: number): void {
  port = listenPort;
  publish();
  if (!timer) {
    timer = setInterval(checkRenewal, RENEWAL_CHECK_MS);
    timer.unref();
  }
}

/** Load a renewed certificate. A bad one is reported, and the working one stays. */
export function checkRenewal(): void {
  if (!active) return;
  try {
    const files = configuredFiles();
    if (!files) throw new Error("The certificate files are gone.");
    const { material, content, keySize } = readFiles(files);
    if (content === active.content) {
      renewalProblem = null;
      return;
    }
    if (content === failedContent) return;
    failedContent = content;
    const loaded = loadCertificate(material);
    const problem = dateProblem(loaded.info);
    if (problem) throw new Error(problem);
    active = { source: files.source, loaded, content, keySize };
    renewalProblem = null;
    failedContent = "";
    console.log(`HTTPS: loaded a renewed certificate for ${loaded.info.subject}, valid until ${loaded.info.validTo.slice(0, 10)}.`);
    publish();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message !== renewalProblem) {
      console.error(`HTTPS: the new certificate was not used. ${message} The earlier certificate still serves.`);
    }
    renewalProblem = message;
  }
}

function assertSettingsMayChange(): void {
  if (disabled === "development") throw httpFail(409, "HTTPS is not used by the development server.", "https_unavailable");
  if (disabled === "environment") throw httpFail(409, "NERDGRAM_HTTPS=off is set. Remove it and start NerdGram again first.", "https_unavailable");
  if (active?.source === "environment") {
    throw httpFail(409, "NERDGRAM_TLS_ variables set the certificate. Change it there.", "https_unavailable");
  }
  if (detectInstallKind() === "docker") {
    throw httpFail(409, "In Docker, mount the certificate files and set the NERDGRAM_TLS_ variables.", "https_unavailable");
  }
}

/** Links are followed, so a linked settings folder cannot hide that it is in the library. */
function insideLibrary(folder: string): boolean {
  const real = (target: string) => {
    try {
      return fs.realpathSync(target);
    } catch {
      return path.resolve(target);
    }
  };
  const relative = path.relative(real(getDataRoot()), real(folder));
  return relative === "" || (relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative));
}

function checked(material: CertificateMaterial): LoadedCertificate {
  const loaded = loadCertificate(material);
  const problem = dateProblem(loaded.info);
  if (problem) throw httpFail(400, problem, "certificate");
  return loaded;
}

/** What a certificate says, without saving or using it. */
export function previewCertificate(material: CertificateMaterial): CertificateInfo {
  assertSettingsMayChange();
  return checked(material).info;
}

function assertFolderIsPrivate(): void {
  if (insideLibrary(path.dirname(path.dirname(savedCertificateFile())))) {
    throw httpFail(
      409,
      "This install keeps its own settings inside the diagram folder, so the private key would be shared and backed up with the diagrams. Set the NERDGRAM_TLS_ variables instead.",
      "https_unavailable",
    );
  }
}

/**
 * Make a self-signed certificate and use it. Without names or a key size, the
 * ones from the generated certificate in use are kept, which is how it renews.
 */
export async function generateAndSave(request: GenerateRequest): Promise<void> {
  assertSettingsMayChange();
  assertFolderIsPrivate();
  if (generating) throw httpFail(409, "NerdGram is already making a certificate. Wait for it to finish.", "busy");
  const earlier = active?.keySize ? active : null;
  const names = request.names ?? earlier?.loaded.info.names.filter((name) => !(LOCAL_NAMES as readonly string[]).includes(name)) ?? [];
  const keySize = request.keySize ?? earlier?.keySize ?? DEFAULT_KEY_SIZE;
  generating = true;
  try {
    await saveCertificate(await generateCertificate(names, keySize), keySize);
  } finally {
    generating = false;
  }
}

/** Save the certificate, then refuse clear text from here on. No restart. */
export async function saveCertificate(material: CertificateMaterial, generatedKeySize: KeySize | null = null): Promise<void> {
  assertSettingsMayChange();
  const loaded = checked(material);
  assertFolderIsPrivate();
  const file = savedCertificateFile();
  const folder = path.dirname(file);
  const text = `${JSON.stringify({
    schemaVersion: 1,
    certificate: material.certificate?.toString("base64"),
    key: material.key?.toString("base64"),
    ca: material.ca?.toString("base64"),
    pfx: material.pfx?.toString("base64"),
    passphrase: material.passphrase,
    generatedKeySize: generatedKeySize ?? undefined,
  })}\n`;
  await fs.promises.mkdir(folder, { recursive: true, mode: 0o700 });
  await fs.promises.chmod(folder, 0o700);
  const temporary = path.join(folder, `.certificate-${process.pid}-${randomBytes(6).toString("hex")}.tmp`);
  try {
    const handle = await fs.promises.open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.promises.rename(temporary, file);
  } catch (err) {
    await fs.promises.rm(temporary, { force: true });
    throw httpFail(500, `The certificate could not be saved (${(err as NodeJS.ErrnoException).code ?? "error"}). HTTPS did not change.`, "storage");
  }
  active = { source: "settings", loaded, content: text, keySize: generatedKeySize };
  renewalProblem = null;
  failedContent = "";
  console.log(`HTTPS is on for ${loaded.info.names.join(", ")}, valid until ${loaded.info.validTo.slice(0, 10)}. Clear text is refused.`);
  publish();
}

/** Delete the saved certificate and key, and allow plain HTTP again. */
export async function removeCertificate(): Promise<void> {
  assertSettingsMayChange();
  await fs.promises.rm(savedCertificateFile(), { force: true });
  if (!active) return;
  active = null;
  renewalProblem = null;
  failedContent = "";
  console.log("HTTPS is off. NerdGram uses plain HTTP again.");
  publish();
}

export function stopHttps(): void {
  if (timer) clearInterval(timer);
  timer = null;
  const wasActive = active !== null;
  active = null;
  renewalProblem = null;
  failedContent = "";
  disabled = null;
  if (wasActive) publish();
  expiry = null;
  port = 0;
}

export function httpsStatus(now = Date.now()): HttpsStatus {
  const info = active?.loaded.info ?? null;
  return {
    active: active !== null,
    source: active?.source ?? null,
    certificate: info
      ? {
          ...info,
          expired: Date.parse(info.validTo) < now,
          expiresSoon: expiresSoon(info, now),
          daysLeft: daysLeft(info, now),
        }
      : null,
    generated: active?.keySize ? { keySize: active.keySize } : null,
    renewalProblem,
    disabled,
  };
}

/** Checked at most every 12 hours, and again as soon as the certificate changes. */
export function httpsExpiry(now = Date.now()): HttpsExpiry {
  const age = expiry ? now - Date.parse(expiry.checkedAt) : Number.POSITIVE_INFINITY;
  if (expiry && age >= 0 && age < EXPIRY_CHECK_MS) return expiry;
  const { certificate, source } = httpsStatus(now);
  expiry = {
    checkedAt: new Date(now).toISOString(),
    warning:
      certificate && source && (certificate.expired || certificate.expiresSoon)
        ? { fingerprint: certificate.fingerprint, validTo: certificate.validTo, daysLeft: certificate.daysLeft, expired: certificate.expired, source }
        : null,
  };
  return expiry;
}

/** The certificate that browsers are shown, with its CA when there is one. Never the key. */
export function publicCertificate(): string | null {
  return active?.loaded.publicChain ?? null;
}
