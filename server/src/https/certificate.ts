import { createPrivateKey, X509Certificate, type KeyObject } from "node:crypto";
import net from "node:net";
import { duplexPair } from "node:stream";
import tls from "node:tls";
import { normalizeHostname } from "../security.js";
import { httpFail } from "../storage.js";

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
};

export type LoadedCertificate = {
  options: tls.SecureContextOptions;
  info: CertificateInfo;
  /** Public certificates only, leaf first. Local clients on this machine trust these. */
  publicChain: string;
};

const SERVER_AUTH = "1.3.6.1.5.5.7.3.1";
const PEM_CERT = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;
const PEM_KEY = /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|-----BEGIN ENCRYPTED PRIVATE KEY-----/;
export const EXPIRY_WARNING_DAYS = 30;
const DAY_MS = 86_400_000;

function bad(message: string): Error {
  return httpFail(400, message, "certificate");
}

/** PEM with one or more certificates, or a single DER certificate such as a Windows .cer file. */
function readCertificates(bytes: Buffer, label: string): X509Certificate[] {
  const text = bytes.toString("latin1");
  const blocks = text.match(PEM_CERT);
  try {
    if (blocks) return blocks.map((block) => new X509Certificate(block));
    if (PEM_KEY.test(text)) throw bad(`The ${label} file holds a private key, not a certificate.`);
    if (/-----BEGIN CERTIFICATE REQUEST-----|-----BEGIN NEW CERTIFICATE REQUEST-----/.test(text)) {
      throw bad(`The ${label} file is a signing request. Send it to your certificate authority, then use the certificate that comes back.`);
    }
    if (/-----BEGIN PKCS7-----/.test(text)) throw bad(`The ${label} file is a PKCS #7 bundle. Export it as PEM (Base-64) instead.`);
    return [new X509Certificate(bytes)];
  } catch (err) {
    if ((err as { status?: number }).status) throw err;
    throw bad(`The ${label} file is not a certificate NerdGram can read. Use a PEM, CRT, or CER file.`);
  }
}

function readKey(bytes: Buffer, passphrase: string | undefined): KeyObject {
  const text = bytes.toString("latin1");
  const encrypted = /ENCRYPTED/.test(text);
  if (encrypted && !passphrase) throw bad("The private key has a password. Enter it, then try again.");
  try {
    if (/-----BEGIN /.test(text)) return createPrivateKey({ key: bytes, format: "pem", passphrase });
    try {
      return createPrivateKey({ key: bytes, format: "der", type: "pkcs8", passphrase });
    } catch {
      return createPrivateKey({ key: bytes, format: "der", type: "pkcs1" });
    }
  } catch {
    throw bad(
      encrypted
        ? "The private key could not be opened. Check its password."
        : "The private key file is not a key NerdGram can read. Use a PEM key file.",
    );
  }
}

function signedBy(cert: X509Certificate, issuer: X509Certificate): boolean {
  try {
    return cert.checkIssued(issuer) && cert.verify(issuer.publicKey);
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
    if (signedBy(last, last)) return chain;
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

function infoOf(leaf: X509Certificate): CertificateInfo {
  return {
    subject: commonName(leaf.subject),
    issuer: commonName(leaf.issuer),
    names: certificateNames(leaf),
    validFrom: new Date(leaf.validFrom).toISOString(),
    validTo: new Date(leaf.validTo).toISOString(),
    selfSigned: signedBy(leaf, leaf),
    fingerprint: leaf.fingerprint256,
  };
}

/** Problems that make a certificate useless to a browser, whatever its dates are. */
function assertUsable(leaf: X509Certificate, pool: readonly X509Certificate[], ca: readonly X509Certificate[]): void {
  const selfSigned = signedBy(leaf, leaf);
  if (leaf.ca && !selfSigned) {
    throw bad("The identity certificate is a CA certificate. Use the certificate that was made for this machine there, and the CA certificate in the CA field.");
  }
  // For a certificate, Node reports the extended key usage list as keyUsage.
  const usage = leaf.keyUsage as readonly string[] | undefined;
  if (usage && usage.length > 0 && !usage.includes(SERVER_AUTH)) {
    throw bad("The identity certificate is not for a server. Make one with the Server Authentication usage.");
  }
  if (certificateNames(leaf).length === 0) {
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

export function expiresSoon(info: CertificateInfo, now = Date.now()): boolean {
  const left = Date.parse(info.validTo) - now;
  return left > 0 && left <= EXPIRY_WARNING_DAYS * DAY_MS;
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

/** Node has no call that opens a PFX. A server socket that is never connected reports the certificate it would present. */
function certificateInPfx(options: tls.SecureContextOptions): X509Certificate | undefined {
  const [near, far] = duplexPair();
  const socket = new tls.TLSSocket(far as net.Socket, { isServer: true, secureContext: tls.createSecureContext(options) });
  socket.on("error", () => undefined);
  try {
    return socket.getX509Certificate();
  } finally {
    socket.destroy();
    near.destroy();
  }
}

function loadPfx(material: CertificateMaterial): LoadedCertificate {
  const pfx = material.pfx!;
  const ca = material.ca ? readCertificates(material.ca, "CA certificate") : [];
  const options: tls.SecureContextOptions = { pfx, passphrase: material.passphrase ?? "", minVersion: "TLSv1.2" };
  try {
    tls.createSecureContext(options);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/mac verify/i.test(message)) throw bad("The PFX file could not be opened. Check its password.");
    if (/unsupported/i.test(message)) {
      throw bad("The PFX file uses old encryption. Export it again with AES256-SHA256 encryption.");
    }
    if (/too small|too weak/i.test(message)) {
      throw bad("The certificate or its key is too weak. Use RSA 2048 or larger, or an EC P-256 key, signed with SHA-256.");
    }
    throw bad("The PFX file is not one NerdGram can read. It has to hold the certificate and its private key.");
  }
  const leaf = certificateInPfx(options);
  if (!leaf) throw bad("The PFX file holds no certificate.");
  assertUsable(leaf, ca, ca);
  const chain = chainFrom(leaf, ca);
  return { options, info: infoOf(leaf), publicChain: chain.map((item) => item.toString()).join("") };
}

/** Read and check the files. Throws an httpFail with a plain reason. Dates are left to dateProblem. */
export function loadCertificate(material: CertificateMaterial): LoadedCertificate {
  if (material.pfx) return loadPfx(material);
  if (!material.certificate) throw bad("Choose the identity certificate.");
  const own = readCertificates(material.certificate, "identity certificate");
  const keyBytes = material.key ?? (PEM_KEY.test(material.certificate.toString("latin1")) ? material.certificate : undefined);
  if (!keyBytes) throw bad("Choose the private key that belongs to the identity certificate.");
  const key = readKey(keyBytes, material.passphrase);
  const leaf = own.find((item) => item.checkPrivateKey(key));
  if (!leaf) throw bad("The private key does not belong to the identity certificate. Use the key that was made with it.");
  const ca = material.ca ? readCertificates(material.ca, "CA certificate") : [];
  const pool = [...own, ...ca];
  assertUsable(leaf, pool, ca);
  const chain = chainFrom(leaf, pool);
  // Clients already hold the root, so only the leaf and intermediates are sent.
  const sent = chain.filter((item, index) => index === 0 || !signedBy(item, item));
  const options: tls.SecureContextOptions = {
    cert: sent.map((item) => item.toString()).join(""),
    key: key.export({ type: "pkcs8", format: "pem" }) as string,
    minVersion: "TLSv1.2",
  };
  checkContext(options);
  return { options, info: infoOf(leaf), publicChain: chain.map((item) => item.toString()).join("") };
}
