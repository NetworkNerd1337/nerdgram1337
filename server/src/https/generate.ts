import { createHash, generateKeyPair, randomBytes, sign, type KeyObject } from "node:crypto";
import net from "node:net";
import { promisify } from "node:util";
import { httpFail } from "../storage.js";
import type { CertificateMaterial } from "./certificate.js";

/** 8192 is the most that common browsers and tools accept. */
export const KEY_SIZES = [2048, 3072, 4096, 8192] as const;
export type KeySize = (typeof KEY_SIZES)[number];
export const DEFAULT_KEY_SIZE: KeySize = 4096;
/** Two years. Apple devices refuse more than 825 days. */
export const GENERATED_DAYS = 730;
export const LOCAL_NAMES = ["localhost", "127.0.0.1", "::1"] as const;

const DAY_MS = 86_400_000;
const MAX_NAMES = 50;
const DNS_NAME = /^(?:\*\.)?(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

export const makeKeyPair = promisify(generateKeyPair);

export type GenerateRequest = { names?: string[]; keySize?: KeySize; autoRenew?: boolean };

/** Names go into the certificate, so anything that is not a plain name or address is refused. */
export function readGenerateRequest(body: Record<string, unknown>): GenerateRequest {
  const request: GenerateRequest = {};
  if (body.keySize !== undefined) {
    const size = KEY_SIZES.find((item) => item === body.keySize);
    if (!size) throw httpFail(400, `The key size has to be ${KEY_SIZES.join(", ")}.`, "invalid");
    request.keySize = size;
  }
  if (body.autoRenew !== undefined) {
    if (typeof body.autoRenew !== "boolean") throw httpFail(400, "autoRenew has to be true or false.", "invalid");
    request.autoRenew = body.autoRenew;
  }
  if (body.names !== undefined) {
    if (!Array.isArray(body.names) || body.names.length > MAX_NAMES) {
      throw httpFail(400, `Send a list of up to ${MAX_NAMES} names and addresses.`, "invalid");
    }
    request.names = body.names.map((item: unknown) => {
      const name = typeof item === "string" ? item.trim().toLowerCase() : "";
      const numbers = /^[\d.]+$/.test(name) && !net.isIPv4(name);
      const address = net.isIP(name) !== 0 && !name.includes("%");
      if (!address && (numbers || !DNS_NAME.test(name))) throw httpFail(400, "One of the names is not a name or an address.", "invalid");
      return name;
    });
  }
  return request;
}

export function der(tag: number, ...parts: Buffer[]): Buffer {
  const content = Buffer.concat(parts);
  const size = content.length;
  const length = size < 0x80 ? [size] : size < 0x100 ? [0x81, size] : size < 0x10000 ? [0x82, size >> 8, size & 0xff] : [0x83, size >> 16, (size >> 8) & 0xff, size & 0xff];
  return Buffer.concat([Buffer.from([tag, ...length]), content]);
}

export const sequence = (...parts: Buffer[]) => der(0x30, ...parts);
export const oid = (hex: string) => der(0x06, Buffer.from(hex, "hex"));
const extension = (id: string, critical: boolean, value: Buffer) =>
  sequence(oid(id), ...(critical ? [der(0x01, Buffer.from([0xff]))] : []), der(0x04, value));

function time(date: Date): Buffer {
  const text = date.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return date.getUTCFullYear() < 2050 ? der(0x17, Buffer.from(`${text.slice(2)}Z`)) : der(0x18, Buffer.from(`${text}Z`));
}

function addressBytes(address: string): Buffer {
  if (net.isIPv4(address)) return Buffer.from(address.split(".").map(Number));
  // The URL form writes a trailing IPv4 part as hex, so only groups are left.
  const [head = "", tail] = new URL(`http://[${address}]`).hostname.slice(1, -1).split("::");
  const groups = (part: string | undefined) => (part ? part.split(":") : []);
  const before = groups(head);
  const after = groups(tail);
  const all = tail === undefined ? before : [...before, ...Array<string>(8 - before.length - after.length).fill("0"), ...after];
  return Buffer.from(all.map((group) => group.padStart(4, "0")).join(""), "hex");
}

export const SHA256_WITH_RSA = sequence(oid("2a864886f70d01010b"), der(0x05));

/** What a server certificate is for and the names it covers. A signing request asks for the same ones. */
export function serverExtensions(names: readonly string[]): Buffer[] {
  return [
    // Digital signature and key encipherment.
    extension("551d0f", true, der(0x03, Buffer.from([5, 0xa0]))),
    extension("551d25", false, sequence(oid("2b06010505070301"))),
    extension("551d11", false, sequence(...names.map((name) => (net.isIP(name) ? der(0x87, addressBytes(name)) : der(0x82, Buffer.from(name)))))),
  ];
}

export function pem(label: string, bytes: Buffer): string {
  return `-----BEGIN ${label}-----\n${bytes.toString("base64").replace(/(.{64})(?!$)/g, "$1\n")}\n-----END ${label}-----\n`;
}

function certificateFor(names: readonly string[], publicKey: KeyObject, privateKey: KeyObject, now: number): Buffer {
  const subject = sequence(der(0x31, sequence(oid("550403"), der(0x0c, Buffer.from("NerdGram")))));
  const spki = publicKey.export({ type: "spki", format: "der" });
  const keyId = createHash("sha256").update(spki).digest().subarray(0, 20);
  const serial = randomBytes(16);
  // Positive, and with no leading zero byte.
  serial[0] = (serial[0]! & 0x7f) | 0x40;
  const body = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, serial),
    SHA256_WITH_RSA,
    subject,
    // An hour of slack, for a device whose clock is behind.
    sequence(time(new Date(now - 3_600_000)), time(new Date(now + GENERATED_DAYS * DAY_MS))),
    subject,
    spki,
    der(
      0xa3,
      sequence(
        extension("551d13", true, sequence()),
        ...serverExtensions(names),
        extension("551d0e", false, der(0x04, keyId)),
        extension("551d23", false, sequence(der(0x80, keyId))),
      ),
    ),
  );
  return sequence(body, SHA256_WITH_RSA, der(0x03, Buffer.from([0]), sign("sha256", body, privateKey)));
}

/** A certificate that signs itself. The key pair is made off the main thread, because a large one takes a while. */
export async function generateCertificate(names: readonly string[], keySize: KeySize, now = Date.now()): Promise<CertificateMaterial> {
  const { publicKey, privateKey } = await makeKeyPair("rsa", { modulusLength: keySize });
  const all = [...new Set([...names, ...LOCAL_NAMES])];
  return {
    certificate: Buffer.from(pem("CERTIFICATE", certificateFor(all, publicKey, privateKey, now))),
    key: Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }) as string),
  };
}
