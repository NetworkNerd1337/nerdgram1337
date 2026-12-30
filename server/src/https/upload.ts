import { httpFail } from "../storage.js";
import type { CertificateMaterial } from "./certificate.js";

const MAX_FILE_BYTES = 256 * 1024;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const LABELS = { certificate: "identity certificate", key: "private key", ca: "CA certificate", pfx: "PFX" } as const;

/** Files arrive as base64 in JSON. Messages name the field, never what it holds. */
export function readCertificateUpload(body: Record<string, unknown>): CertificateMaterial {
  const material: CertificateMaterial = {};
  for (const name of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    const value = body[name];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string" || !BASE64.test(value)) {
      throw httpFail(400, `The ${LABELS[name]} file did not arrive whole. Choose it again.`, "invalid");
    }
    const bytes = Buffer.from(value, "base64");
    if (bytes.length > MAX_FILE_BYTES) throw httpFail(400, `The ${LABELS[name]} file is too large to be a certificate or key.`, "invalid");
    material[name] = bytes;
  }
  if (typeof body.passphrase === "string" && body.passphrase) {
    if (body.passphrase.length > 1024) throw httpFail(400, "The password is too long.", "invalid");
    material.passphrase = body.passphrase;
  }
  if (material.pfx && (material.certificate || material.key)) {
    throw httpFail(400, "Send a PFX file, or a certificate with its key, not both.", "invalid");
  }
  if (body.request === true && (material.pfx || material.key)) {
    throw httpFail(400, "Send only the signed certificate and its CA chain. NerdGram already has the private key.", "invalid");
  }
  if (!material.pfx && !material.certificate) throw httpFail(400, "Choose the identity certificate, or a PFX file.", "invalid");
  return material;
}
