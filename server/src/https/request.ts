import { createPrivateKey, randomUUID, sign, type KeyObject } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { httpFail } from "../storage.js";
import { loadCertificate, namesCover, readCertificates, type CertificateInfo, type CertificateMaterial } from "./certificate.js";
import { DEFAULT_KEY_SIZE, der, makeKeyPair, oid, pem, readGenerateRequest, sequence, serverExtensions, SHA256_WITH_RSA, type KeySize } from "./generate.js";
import { assertFolderIsPrivate, assertSettingsMayChange, previewCertificate, saveCertificate, savedCertificateFile, writePrivate } from "./state.js";

/**
 * A certificate signing request that waits for its certificate. What matters is
 * the private key made with it: without that key the signed certificate is
 * useless. Both are in one file, beside the certificate in use and never in it.
 */
type SigningRequest = {
  id: string;
  createdAt: string;
  names: string[];
  keySize: KeySize;
  subject: RequestSubject;
  csr: string;
  /** Base64 of the PEM text, the same form as in the saved certificate. */
  key: string;
};

export type RequestSubject = { organization?: string; city?: string; state?: string; country?: string };
export type RequestDetails = { names: string[]; keySize: KeySize; subject: RequestSubject };

export type RequestStatus =
  | { id: string; createdAt: string; names: string[]; keySize: KeySize; subject: RequestSubject; /** Only for a browser on this machine. */ csr: string | null; damaged: false }
  | { id: "damaged"; damaged: true };

/** The most each part of a name may hold, from X.520. */
const LIMITS = { organization: 64, city: 128, state: 128 } as const;
const MOST_COMMON_NAME = 64;

let making = false;

export function savedRequestFile(): string {
  return path.join(path.dirname(savedCertificateFile()), "request.json");
}

/** Unlike a self-signed certificate, nothing is added to the names. Public authorities refuse localhost. */
export function readRequestDetails(body: Record<string, unknown>): RequestDetails {
  const { names, keySize } = readGenerateRequest({ names: body.names, keySize: body.keySize });
  if (!names || names.length === 0) throw httpFail(400, "Enter at least one name or address that people use to open NerdGram.", "invalid");
  const subject: RequestSubject = {};
  for (const field of ["organization", "city", "state", "country"] as const) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") throw httpFail(400, `The ${field} has to be text.`, "invalid");
    const text = value.trim();
    if (!text) continue;
    if (field === "country") {
      if (!/^[A-Za-z]{2}$/.test(text)) throw httpFail(400, "The country has to be a two-letter code, such as US.", "invalid");
      subject.country = text.toUpperCase();
      continue;
    }
    if (/\p{C}/u.test(text)) throw httpFail(400, `The ${field} has a character that cannot be used.`, "invalid");
    if ([...text].length > LIMITS[field]) throw httpFail(400, `The ${field} can have up to ${LIMITS[field]} characters.`, "invalid");
    subject[field] = text;
  }
  return { names: [...new Set(names)], keySize: keySize ?? DEFAULT_KEY_SIZE, subject };
}

function requestFor({ names, subject }: RequestDetails, publicKey: KeyObject, privateKey: KeyObject): string {
  const part = (id: string, value: string | undefined, tag = 0x0c) => (value ? [der(0x31, sequence(oid(id), der(tag, Buffer.from(value))))] : []);
  const body = sequence(
    der(0x02, Buffer.from([0])),
    sequence(
      ...part("550406", subject.country, 0x13),
      ...part("550408", subject.state),
      ...part("550407", subject.city),
      ...part("55040a", subject.organization),
      ...part("550403", names.find((name) => name.length <= MOST_COMMON_NAME)),
    ),
    publicKey.export({ type: "spki", format: "der" }),
    // The extensions the authority is asked for.
    der(0xa0, sequence(oid("2a864886f70d01090e"), der(0x31, sequence(...serverExtensions(names))))),
  );
  return pem("CERTIFICATE REQUEST", sequence(body, SHA256_WITH_RSA, der(0x03, Buffer.from([0]), sign("sha256", body, privateKey))));
}

function readJson(file: string): Record<string, unknown> | null {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (["ENOENT", "ENOTDIR"].includes((err as NodeJS.ErrnoException).code ?? "")) return null;
    throw err;
  }
  return JSON.parse(text) as Record<string, unknown>;
}

/** Saving the certificate comes first, so a stop right after it leaves a request that is already used. */
function isInstalled(request: SigningRequest): boolean {
  try {
    return readJson(savedCertificateFile())?.key === request.key;
  } catch {
    return false;
  }
}

function readSaved(): SigningRequest | "damaged" | null {
  try {
    const value = readJson(savedRequestFile()) as SigningRequest | null;
    if (!value) return null;
    if (typeof value.id !== "string" || typeof value.csr !== "string" || typeof value.key !== "string" || !Array.isArray(value.names)) return "damaged";
    createPrivateKey(Buffer.from(value.key, "base64"));
    return value;
  } catch {
    // The error can quote the text it read, and that text holds the key.
    return "damaged";
  }
}

function waiting(): SigningRequest {
  const request = readSaved();
  if (request === "damaged") throw httpFail(409, "The saved signing request cannot be read. Delete it and create a new one.", "https_unavailable");
  if (!request || isInstalled(request)) throw httpFail(404, "No signing request is waiting.", "not_found");
  return request;
}

export function requestStatus(local: boolean): RequestStatus | null {
  const request = readSaved();
  if (request === "damaged") return { id: "damaged", damaged: true };
  if (!request || isInstalled(request)) return null;
  const { id, createdAt, names, keySize, subject, csr } = request;
  return { id, createdAt, names, keySize, subject, csr: local ? csr : null, damaged: false };
}

export function requestFile(): string {
  return waiting().csr;
}

/** Make a key and a request for it. The key pair is made off the main thread, because a large one takes a while. */
export async function createRequest(details: RequestDetails): Promise<void> {
  assertSettingsMayChange();
  assertFolderIsPrivate();
  if (making) throw httpFail(409, "NerdGram is already making a signing request. Wait for it to finish.", "busy");
  if (requestStatus(true)) throw httpFail(409, "A signing request is already waiting. Delete it first to start over.", "request_waiting");
  making = true;
  try {
    const { publicKey, privateKey } = await makeKeyPair("rsa", { modulusLength: details.keySize });
    const request: SigningRequest & { schemaVersion: 1 } = {
      schemaVersion: 1,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...details,
      csr: requestFor(details, publicKey, privateKey),
      key: Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }) as string).toString("base64"),
    };
    await writePrivate(savedRequestFile(), `${JSON.stringify(request)}\n`, () => true, "The signing request could not be saved");
    console.log(`HTTPS: made a signing request for ${details.names.join(", ")}.`);
  } finally {
    making = false;
  }
}

/** The key goes with it, for good. The id keeps an old tab from deleting a newer request. */
export async function deleteRequest(id: string): Promise<void> {
  const current = requestStatus(true);
  if (!current) throw httpFail(404, "No signing request is waiting.", "not_found");
  if (current.id !== id) throw httpFail(409, "Another signing request is waiting now. Load the page again.", "busy");
  try {
    await fs.promises.rm(savedRequestFile(), { force: true });
  } catch (err) {
    throw httpFail(500, `The signing request could not be deleted (${(err as NodeJS.ErrnoException).code ?? "error"}).`, "storage");
  }
  console.log("HTTPS: deleted the signing request and its private key.");
}

/** The uploaded certificate with the waiting key, once it is sure that they belong together. */
function withWaitingKey(upload: CertificateMaterial): { request: SigningRequest; material: CertificateMaterial } {
  const request = waiting();
  const key = Buffer.from(request.key, "base64");
  const own = createPrivateKey(key);
  if (!readCertificates(upload.certificate!, "signed certificate").some((item) => item.checkPrivateKey(own))) {
    throw httpFail(400, "This certificate was not made from the signing request that is waiting. Choose the certificate your authority made from it.", "certificate");
  }
  return { request, material: { certificate: upload.certificate, key, ca: upload.ca } };
}

/** The short form of an IPv6 address, which is how a certificate's names are read. */
function short(name: string): string {
  return net.isIPv6(name) ? new URL(`http://[${name}]`).hostname.slice(1, -1) : name;
}

/** What the signed certificate says, without saving or using it. */
export function previewFromRequest(upload: CertificateMaterial): { certificate: CertificateInfo; missingNames: string[]; chainMissing: boolean } {
  assertSettingsMayChange();
  const { request, material } = withWaitingKey(upload);
  const certificate = previewCertificate(material);
  return {
    certificate,
    missingNames: request.names.filter((name) => !certificate.names.includes(name) && !namesCover(certificate.names, short(name))),
    chainMissing: loadCertificate(material).alone,
  };
}

/** Use the signed certificate, then delete the request. In that order, so a stop in between loses nothing. */
export async function installFromRequest(upload: CertificateMaterial): Promise<void> {
  assertSettingsMayChange();
  await saveCertificate(withWaitingKey(upload).material);
  clearInstalledRequest();
}

/** Delete a request whose certificate is in place. Also run at the start, for an install that was interrupted. */
export function clearInstalledRequest(): void {
  const request = readSaved();
  if (!request || request === "damaged" || !isInstalled(request)) return;
  try {
    fs.rmSync(savedRequestFile(), { force: true });
  } catch (err) {
    console.error(`HTTPS: the used signing request could not be deleted (${(err as NodeJS.ErrnoException).code ?? "error"}). NerdGram tries again when it starts.`);
  }
}
