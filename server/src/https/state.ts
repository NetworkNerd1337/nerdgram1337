import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type tls from "node:tls";
import { instanceFilePath } from "../instanceConfig.js";
import {
  dateProblem,
  expiresSoon,
  loadCertificate,
  type CertificateInfo,
  type CertificateMaterial,
  type LoadedCertificate,
} from "./certificate.js";
import { localCertificatePath } from "./localFetch.js";

/** `environment` is file paths in NERDGRAM_TLS_* variables. `settings` is files this install keeps. */
export type HttpsSource = "environment" | "settings";

export type HttpsStatus = {
  /** True when this server refuses clear text. */
  active: boolean;
  source: HttpsSource | null;
  certificate: (CertificateInfo & { expired: boolean; expiresSoon: boolean; daysLeft: number }) | null;
  /** A renewed file that could not be used. The earlier certificate still serves. */
  renewalProblem: string | null;
  /** NERDGRAM_HTTPS=off, or the development server. */
  disabled: "environment" | "development" | null;
};

type Active = { source: HttpsSource; loaded: LoadedCertificate; digest: string };

const RENEWAL_CHECK_MS = 60_000;

let active: Active | null = null;
let renewalProblem: string | null = null;
let failedDigest = "";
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

/** Certificates this install keeps sit beside its instance file, never in the diagram folder. */
export function savedHttpsFolder(): string {
  return path.join(path.dirname(instanceFilePath()), "https");
}

function env(name: string): string | null {
  return process.env[name]?.trim() || null;
}

type Files = { source: HttpsSource; paths: Partial<Record<"certificate" | "key" | "ca" | "pfx" | "passphrase", string>> };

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
  const folder = savedHttpsFolder();
  const saved = (name: string) => {
    const file = path.join(folder, name);
    return fs.existsSync(file) ? file : undefined;
  };
  const paths = {
    certificate: saved("certificate.pem"),
    key: saved("key.pem"),
    ca: saved("ca.pem"),
    pfx: saved("identity.pfx"),
    passphrase: saved("passphrase"),
  };
  return paths.certificate || paths.pfx ? { source: "settings", paths } : null;
}

const FILE_LABEL = {
  certificate: "identity certificate",
  key: "private key",
  ca: "CA certificate",
  pfx: "PFX",
  passphrase: "password",
} as const;

function readFiles(files: Files): { material: CertificateMaterial; digest: string } {
  const hash = createHash("sha256");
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
    hash.update(`${name}:${bytes.length}:`).update(bytes);
    if (name === "passphrase") material.passphrase = bytes.toString("utf8").replace(/\r?\n$/, "");
    else material[name] = bytes;
  }
  return { material, digest: hash.digest("hex") };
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
    const { material, digest } = readFiles(files);
    active = { source: files.source, loaded: loadCertificate(material), digest };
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
    const { material, digest } = readFiles(files);
    if (digest === active.digest) {
      renewalProblem = null;
      return;
    }
    if (digest === failedDigest) return;
    failedDigest = digest;
    const loaded = loadCertificate(material);
    const problem = dateProblem(loaded.info);
    if (problem) throw new Error(problem);
    active = { source: files.source, loaded, digest };
    renewalProblem = null;
    failedDigest = "";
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

export function stopHttps(): void {
  if (timer) clearInterval(timer);
  timer = null;
  const wasActive = active !== null;
  active = null;
  renewalProblem = null;
  failedDigest = "";
  disabled = null;
  if (wasActive) publish();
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
          daysLeft: Math.max(0, Math.floor((Date.parse(info.validTo) - now) / 86_400_000)),
        }
      : null,
    renewalProblem,
    disabled,
  };
}
