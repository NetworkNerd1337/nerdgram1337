import { spawnSync } from "node:child_process";
import { createPrivateKey, X509Certificate, type KeyObject } from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import { fileURLToPath } from "node:url";
import { normalizeHostname } from "../security.js";
import { httpFail } from "../storage.js";
import { certificatesInBundle, keysInPfx, signatureAlgorithm } from "./asn1.js";

/** The files a person gives NerdGram. Either `pfx`, or `certificate` with `key`. */
export type CertificateMaterial = {
  certificate?: Buffer;
  key?: Buffer;
  /** The authority that signed the certificate, with any intermediates. */
  ca?: Buffer;
  pfx?: Buffer;
  passphrase?: string;
};

export type CertificateInfo = {
  subject: string;
  issuer: string;
  /** Names and addresses the certificate covers, without the DNS: or IP Address: prefix. */
  names: string[];
  validFrom: string;
  validTo: string;
  selfSigned: boolean;
  fingerprint: string;
  /** Why some browsers or devices may refuse a certificate that is otherwise fine. */
  caution: string | null;
};

export type LoadedCertificate = {
  options: tls.SecureContextOptions;
  info: CertificateInfo;
  /** The certificate's issuer is another one, and no other certificate came with it. */
  alone: boolean;
  /** Public certificates only, leaf first. Local clients on this machine trust these. */
  publicChain: string;
};

const SERVER_AUTH = "1.3.6.1.5.5.7.3.1";
const PEM_CERT = /-----BEGIN (?:X509 |TRUSTED )?CERTIFICATE-----[\s\S]+?-----END (?:X509 |TRUSTED )?CERTIFICATE-----/g;
const PEM_BUNDLE = /-----BEGIN (?:PKCS7|CMS)-----([\s\S]+?)-----END (?:PKCS7|CMS)-----/;
const PEM_KEY = /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|-----BEGIN ENCRYPTED PRIVATE KEY-----/;
export const EXPIRY_WARNING_DAYS = 60;
const DAY_MS = 86_400_000;

function bad(message: string): Error {
  return httpFail(400, message, "certificate");
}

/**
 * Undo what tools do to a text file on the way: UTF-16 from PowerShell, a byte
 * order mark, and Base64 with no BEGIN line. Binary files come back unchanged.
 */
function normalize(bytes: Buffer): Buffer {
  let out = bytes;
  if (out[0] === 0xff && out[1] === 0xfe) out = Buffer.from(out.subarray(2).toString("utf16le"), "utf8");
  else if (out[0] === 0xfe && out[1] === 0xff) out = Buffer.from(Buffer.from(out.subarray(2, out.length - (out.length % 2))).swap16().toString("utf16le"), "utf8");
  else if (out[0] === 0x2d && out[1] === 0 && out[2] === 0x2d) out = Buffer.from(out.toString("utf16le"), "utf8");
  if (out[0] === 0xef && out[1] === 0xbb && out[2] === 0xbf) out = out.subarray(3);
  const text = out.toString("latin1").trim();
  // DER starts with 0x30, which is also the character 0, but is never all Base64.
  return text.length > 64 && /^[A-Za-z0-9+/\s]+={0,2}$/.test(text) ? Buffer.from(text, "base64") : out;
}

/** PEM or DER, one certificate or many, or a PKCS #7 bundle from a certificate authority. */
export function readCertificates(input: Buffer, label: string): X509Certificate[] {
  const bytes = normalize(input);
  const text = bytes.toString("latin1");
  const blocks = text.match(PEM_CERT);
  const bundle = PEM_BUNDLE.exec(text)?.[1];
  try {
    if (blocks) return blocks.map((block) => new X509Certificate(block));
    const packed = certificatesInBundle(bundle ? Buffer.from(bundle, "base64") : bytes);
    if (packed) {
      if (packed.length === 0) throw bad(`The ${label} file is a bundle with no certificate in it.`);
      return packed.map((item) => new X509Certificate(item));
    }
    if (PEM_KEY.test(text)) throw bad(`The ${label} file holds a private key, not a certificate.`);
    if (/-----BEGIN (?:NEW )?CERTIFICATE REQUEST-----/.test(text)) {
      throw bad(`The ${label} file is a signing request. Send it to your certificate authority, then use the certificate that comes back.`);
    }
    if (keysInPfx(bytes)) throw bad(`The ${label} file is a PFX. Choose One PFX file with both, and put it there.`);
    return [new X509Certificate(bytes)];
  } catch (err) {
    if ((err as { status?: number }).status) throw err;
    throw bad(`The ${label} file is not a certificate NerdGram can read. Use a PEM, CRT, CER, DER, or P7B file.`);
  }
}

type Locked = { pfx?: Buffer; keys?: readonly Buffer[]; pem?: string; passphrase: string };

/** See openLocked.ts. The answer has PEM text, or the reason it could not be opened. */
function openLocked(input: Locked): { certificates: string[]; keys: string[] } | { error: string } {
  const script = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "./openLocked.ts" : "./openLocked.js", import.meta.url));
  const request = JSON.stringify({
    pfx: input.pfx?.toString("base64"),
    keys: (input.keys ?? []).map((key) => key.toString("base64")),
    pem: input.pem,
    passphrase: input.passphrase,
  });
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  // Some Linux builds of Node have no older ciphers to turn on. The second try opens everything else there.
  for (const flags of [["--openssl-legacy-provider"], []]) {
    const run = spawnSync(process.execPath, [...flags, "--no-warnings", script], {
      input: request,
      encoding: "utf8",
      env,
      timeout: 15_000,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["pipe", "pipe", "ignore"],
    });
    if (run.status !== 0 || !run.stdout) continue;
    return JSON.parse(run.stdout) as { certificates: string[]; keys: string[] } | { error: string };
  }
  return { error: "unavailable" };
}

function readKey(input: Buffer, passphrase: string | undefined): KeyObject {
  const bytes = normalize(input);
  const text = bytes.toString("latin1");
  const pem = /-----BEGIN /.test(text);
  const locked = /ENCRYPTED/.test(text);
  if (/-----BEGIN OPENSSH PRIVATE KEY-----/.test(text)) {
    throw bad("The private key is an SSH key. Use the key that was made with the certificate.");
  }
  if (pem && !PEM_KEY.test(text)) throw bad("The private key file holds no private key. Choose the key file that was made with the certificate.");
  if (locked && !passphrase) throw bad("The private key has a password. Enter it, then try again.");
  const attempts: (() => KeyObject)[] = pem
    ? [() => createPrivateKey({ key: bytes, format: "pem", passphrase })]
    : [
        () => createPrivateKey({ key: bytes, format: "der", type: "pkcs8", passphrase }),
        () => createPrivateKey({ key: bytes, format: "der", type: "pkcs1" }),
        () => createPrivateKey({ key: bytes, format: "der", type: "sec1" }),
      ];
  for (const attempt of attempts) {
    try {
      return attempt();
    } catch {
      // The next form, then the older ciphers.
    }
  }
  if (passphrase) {
    const opened = openLocked({ ...(pem ? { pem: text } : { keys: [bytes] }), passphrase });
    if ("keys" in opened && opened.keys[0]) return createPrivateKey(opened.keys[0]);
    throw bad("The private key could not be opened. Check its password.");
  }
  throw bad("The private key file is not a key NerdGram can read. Use a PEM or DER key. If it has a password, enter it.");
}

function signedBy(cert: X509Certificate, issuer: X509Certificate): boolean {
  try {
    return cert.checkIssued(issuer) && cert.verify(issuer.publicKey);
  } catch {
    return false;
  }
}

/** checkIssued refuses a certificate whose key usage leaves out signing certificates, which is right for an issuer and usual for one that signs itself. */
export function signsItself(cert: X509Certificate): boolean {
  try {
    return cert.subject === cert.issuer && cert.verify(cert.publicKey);
  } catch {
    return false;
  }
}

function sameCertificate(a: X509Certificate, b: X509Certificate): boolean {
  return a.fingerprint256 === b.fingerprint256;
}

/** The leaf, then each issuer found in the pool. */
function chainFrom(leaf: X509Certificate, pool: readonly X509Certificate[]): X509Certificate[] {
  const chain = [leaf];
  for (;;) {
    const last = chain[chain.length - 1]!;
    if (signsItself(last)) return chain;
    const next = pool.find((item) => signedBy(last, item) && !chain.some((seen) => sameCertificate(seen, item)));
    if (!next) return chain;
    chain.push(next);
  }
}

function commonName(distinguished: string | undefined): string {
  const lines = (distinguished ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  const cn = lines.find((line) => line.startsWith("CN="));
  return (cn ? cn.slice(3) : lines.join(", ")) || "Unnamed";
}

export function certificateNames(cert: X509Certificate): string[] {
  const names: string[] = [];
  for (const part of (cert.subjectAltName ?? "").split(/,\s*/)) {
    if (part.startsWith("DNS:")) names.push(part.slice(4).replace(/^"|"$/g, "").toLowerCase());
    else if (part.startsWith("IP Address:")) {
      const address = part.slice("IP Address:".length).trim();
      // OpenSSL prints IPv6 in full. The URL form is what a person recognizes.
      const shown = net.isIPv6(address) ? new URL(`http://[${address}]`).hostname.slice(1, -1) : address;
      names.push(shown.toLowerCase());
    }
  }
  return [...new Set(names)];
}

/** True when a browser at `host` would accept a certificate with these names. */
export function namesCover(names: readonly string[], host: string): boolean {
  const wanted = normalizeHostname(host);
  if (!wanted) return false;
  return names.some((name) => {
    if (name === wanted) return true;
    if (!name.startsWith("*.") || net.isIP(wanted)) return false;
    const dot = wanted.indexOf(".");
    return dot > 0 && wanted.slice(dot + 1) === name.slice(2);
  });
}

const MIN_RSA_BITS = 2048;
const MOST_RSA_BITS = 8192;
const EVERYWHERE = new Set(["prime256v1", "secp384r1"]);
const SOME_BROWSERS = new Set(["secp521r1", "brainpoolP256r1", "brainpoolP384r1", "brainpoolP512r1", "brainpoolP256t1", "brainpoolP384t1", "brainpoolP512t1"]);
const NO_TLS = new Set(["dsa", "dh", "x25519", "x448"]);
/** MD5 and SHA-1, with RSA, EC, and DSA keys. */
const BROKEN_SIGNATURES = new Set(["2a864886f70d010104", "2a864886f70d010105", "2b0e03021d", "2a8648ce3d0401", "2a8648ce380403"]);

function describeKey(leaf: X509Certificate): { type: string; curve: string; bits: number } {
  try {
    const key = leaf.publicKey;
    return { type: key.asymmetricKeyType ?? "", curve: key.asymmetricKeyDetails?.namedCurve ?? "", bits: key.asymmetricKeyDetails?.modulusLength ?? 0 };
  } catch {
    // A newer kind of key than this Node knows. The secure context decides.
    return { type: "", curve: "", bits: 0 };
  }
}

/** Refuse what no browser or TLS client connects to, before HTTPS is on and everyone is locked out. */
function assertConnectable(leaf: X509Certificate): void {
  const { type, curve, bits } = describeKey(leaf);
  if (NO_TLS.has(type) || (type === "ec" && !EVERYWHERE.has(curve) && !SOME_BROWSERS.has(curve))) {
    throw bad(`Browsers and other clients cannot connect to a certificate with a ${curve || type.toUpperCase()} key. Use an RSA key of 2048 bits or more, or an EC P-256 or P-384 key.`);
  }
  if ((type === "rsa" || type === "rsa-pss") && bits < MIN_RSA_BITS) {
    throw bad(`The certificate has a ${bits}-bit RSA key, which browsers refuse. Use 2048 bits or more.`);
  }
  if (!signsItself(leaf) && BROKEN_SIGNATURES.has(signatureAlgorithm(leaf.raw))) {
    throw bad("The certificate is signed with SHA-1 or MD5, which browsers refuse. Make one that is signed with SHA-256.");
  }
}

function cautionFor(leaf: X509Certificate): string | null {
  const notes: string[] = [];
  const { type, curve, bits } = describeKey(leaf);
  if (type !== "rsa" && !(type === "ec" && EVERYWHERE.has(curve))) {
    const name = type === "ec" ? curve : type.toUpperCase() || "new";
    notes.push(`Chrome, Edge, and some other browsers cannot open NerdGram with this kind of key (${name}). RSA, EC P-256, and EC P-384 keys work in all of them.`);
  }
  if (bits > MOST_RSA_BITS) notes.push(`Some browsers and tools refuse RSA keys over ${MOST_RSA_BITS} bits, and this one has ${bits}.`);
  if (Date.parse(leaf.validTo) - Date.parse(leaf.validFrom) > 826 * DAY_MS) {
    notes.push("It is valid for more than 825 days, and Apple devices refuse that.");
  }
  return notes.length > 0 ? notes.join(" ") : null;
}

export function infoOf(leaf: X509Certificate): CertificateInfo {
  return {
    subject: commonName(leaf.subject),
    issuer: commonName(leaf.issuer),
    names: certificateNames(leaf),
    validFrom: new Date(leaf.validFrom).toISOString(),
    validTo: new Date(leaf.validTo).toISOString(),
    selfSigned: signsItself(leaf),
    fingerprint: leaf.fingerprint256,
    caution: cautionFor(leaf),
  };
}

/** Problems that make a certificate useless to a browser, whatever its dates are. */
function assertUsable(leaf: X509Certificate, pool: readonly X509Certificate[], ca: readonly X509Certificate[]): void {
  assertConnectable(leaf);
  const selfSigned = signsItself(leaf);
  if (leaf.ca && !selfSigned) {
    throw bad("The identity certificate is a CA certificate. Use the certificate that was made for this machine there, and the CA certificate in the CA field.");
  }
  // For a certificate, Node reports the extended key usage list as keyUsage.
  const usage = leaf.keyUsage as readonly string[] | undefined;
  if (usage && usage.length > 0 && !usage.includes(SERVER_AUTH)) {
    throw bad("The identity certificate is not for a server. Make one with the Server Authentication usage.");
  }
  if (certificateNames(leaf).length === 0) {
    // Browsers stopped reading the common name years ago.
    throw bad("The identity certificate has no Subject Alternative Name. Browsers refuse it. Make one that lists the names and addresses people use to open NerdGram.");
  }
  if (ca.length > 0) {
    const chain = chainFrom(leaf, pool);
    const reached = chain.some((item) => ca.some((authority) => sameCertificate(item, authority)));
    if (!reached) throw bad("The CA certificate did not sign the identity certificate. Use the CA certificate that did.");
    if (!selfSigned && chain.slice(1).some((item) => !item.ca)) {
      throw bad("The CA certificate is not a certificate authority. Use the CA certificate that signed the identity certificate.");
    }
  }
}

/** Dates are separate: a running server keeps an expired certificate, but nobody can add one. */
export function dateProblem(info: CertificateInfo, now = Date.now()): string | null {
  if (now < Date.parse(info.validFrom)) return `The certificate is not valid until ${info.validFrom.slice(0, 10)}. Check the clock on this machine.`;
  if (now > Date.parse(info.validTo)) return `The certificate expired on ${info.validTo.slice(0, 10)}. Replace it with a current one.`;
  return null;
}

/** Whole days, so what decides a warning is the number that people see. */
export function daysLeft(info: CertificateInfo, now = Date.now()): number {
  return Math.max(0, Math.floor((Date.parse(info.validTo) - now) / DAY_MS));
}

export function expiresSoon(info: CertificateInfo, now = Date.now()): boolean {
  return Date.parse(info.validTo) > now && daysLeft(info, now) <= EXPIRY_WARNING_DAYS;
}

function checkContext(options: tls.SecureContextOptions): void {
  try {
    tls.createSecureContext(options);
  } catch (err) {
    const reason = (err as { reason?: string }).reason ?? (err instanceof Error ? err.message : "");
    if (/too small|too weak/i.test(reason)) {
      throw bad("The certificate or its key is too weak. Use RSA 2048 or larger, or an EC P-256 key, signed with SHA-256.");
    }
    throw bad("NerdGram could not use this certificate and key together.");
  }
}

function unpackPfx(material: CertificateMaterial): { own: X509Certificate[]; key: KeyObject } {
  const pfx = normalize(material.pfx!);
  const locked = keysInPfx(pfx);
  if (!locked) throw bad("The PFX file is not one NerdGram can read. It has to hold the certificate and its private key.");
  const opened = openLocked({ pfx, keys: locked, passphrase: material.passphrase ?? "" });
  if ("error" in opened) {
    if (/mac verify|bad decrypt|password|cipherfinal/i.test(opened.error)) {
      throw bad(material.passphrase ? "The PFX file could not be opened. Check its password." : "The PFX file has a password. Enter it, then try again.");
    }
    if (/unsupported|unavailable/i.test(opened.error)) {
      throw bad("This Node.js cannot open the encryption in the PFX file. Export it again with AES256-SHA256 encryption.");
    }
    throw bad("The PFX file is not one NerdGram can read. It has to hold the certificate and its private key.");
  }
  const own = opened.certificates.map((item) => new X509Certificate(item));
  if (!own[0]) throw bad("The PFX file holds no certificate for this machine.");
  const key = opened.keys.map((item) => createPrivateKey(item)).find((item) => own[0]!.checkPrivateKey(item));
  if (!key) throw bad("The PFX file does not hold the private key. Export it again with the private key.");
  return { own, key };
}

function unpackFiles(material: CertificateMaterial): { own: X509Certificate[]; key: KeyObject } {
  if (!material.certificate) throw bad("Choose the identity certificate.");
  const own = readCertificates(material.certificate, "identity certificate");
  const keyBytes = material.key ?? (PEM_KEY.test(normalize(material.certificate).toString("latin1")) ? material.certificate : undefined);
  if (!keyBytes) throw bad("Choose the private key that belongs to the identity certificate.");
  return { own, key: readKey(keyBytes, material.passphrase) };
}

/** Read and check the files. Throws an httpFail with a plain reason. Dates are left to dateProblem. */
export function loadCertificate(material: CertificateMaterial): LoadedCertificate {
  const { own, key } = material.pfx ? unpackPfx(material) : unpackFiles(material);
  const leaf = own.find((item) => item.checkPrivateKey(key));
  if (!leaf) throw bad("The private key does not belong to the identity certificate. Use the key that was made with it.");
  const ca = material.ca ? readCertificates(material.ca, "CA certificate") : [];
  const pool = [...own, ...ca];
  assertUsable(leaf, pool, ca);
  const chain = chainFrom(leaf, pool);
  // Clients already hold the root, so only the leaf and intermediates are sent.
  const sent = chain.filter((item, index) => index === 0 || !signsItself(item));
  const options: tls.SecureContextOptions = {
    cert: sent.map((item) => item.toString()).join(""),
    key: key.export({ type: "pkcs8", format: "pem" }) as string,
    minVersion: "TLSv1.2",
  };
  checkContext(options);
  return { options, info: infoOf(leaf), alone: chain.length === 1 && !signsItself(leaf), publicChain: chain.map((item) => item.toString()).join("") };
}
