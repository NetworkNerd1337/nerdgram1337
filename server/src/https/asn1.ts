/**
 * Just enough ASN.1 to find certificates and keys inside the files a host
 * exports. Nothing here decrypts. Older Windows and Java tools write lengths
 * that are not given up front, so both forms are read.
 */
export type Asn1Node = { tag: number; raw: Buffer; content: Buffer };

const SEQUENCE = 0x30;
const OCTETS = 0x04;
const OID = 0x06;
const MAX_DEPTH = 32;

function readAt(bytes: Buffer, at: number, depth: number): { node: Asn1Node; end: number } {
  if (depth > MAX_DEPTH || at + 2 > bytes.length) throw new Error("asn1");
  const tag = bytes[at]!;
  const first = bytes[at + 1]!;
  // Every file here uses tags below 31, which fit in one byte.
  if ((tag & 0x1f) === 0x1f) throw new Error("asn1");
  let start = at + 2;
  if (first === 0x80) {
    let next = start;
    while (!(bytes[next] === 0 && bytes[next + 1] === 0)) next = readAt(bytes, next, depth + 1).end;
    return { node: { tag, raw: bytes.subarray(at, next + 2), content: bytes.subarray(start, next) }, end: next + 2 };
  }
  let length = first;
  if (first > 0x80) {
    const count = first & 0x7f;
    if (count > 4 || start + count > bytes.length) throw new Error("asn1");
    length = bytes.readUIntBE(start, count);
    start += count;
  }
  const end = start + length;
  if (end > bytes.length) throw new Error("asn1");
  return { node: { tag, raw: bytes.subarray(at, end), content: bytes.subarray(start, end) }, end };
}

export function parseOne(bytes: Buffer): Asn1Node {
  return readAt(bytes, 0, 0).node;
}

export function children(node: Pick<Asn1Node, "content">): Asn1Node[] {
  const found: Asn1Node[] = [];
  for (let at = 0; at < node.content.length; ) {
    const { node: child, end } = readAt(node.content, at, 0);
    found.push(child);
    at = end;
  }
  return found;
}

/** An octet string can be split in parts. */
function octets(node: Asn1Node): Buffer {
  if (node.tag === OCTETS) return node.content;
  if (node.tag === (OCTETS | 0x20)) return Buffer.concat(children(node).map(octets));
  throw new Error("asn1");
}

function oid(node: Asn1Node | undefined): string {
  return node?.tag === OID ? node.content.toString("hex") : "";
}

const SIGNED_DATA = "2a864886f70d010702";
const PLAIN_DATA = "2a864886f70d010701";
const KEY_BAG = "2a864886f70d010c0a0101";
const LOCKED_KEY_BAG = "2a864886f70d010c0a0102";

/** DER certificates in a PKCS #7 bundle (.p7b). Null when it is something else. */
export function certificatesInBundle(bytes: Buffer): Buffer[] | null {
  try {
    const [type, wrapped] = children(parseOne(bytes));
    if (oid(type) !== SIGNED_DATA || !wrapped) return null;
    const set = children(parseOne(wrapped.content)).find((item) => item.tag === 0xa0);
    return set ? children(set).filter((item) => item.tag === SEQUENCE).map((item) => item.raw) : [];
  } catch {
    return null;
  }
}

/** DER private keys in a PFX, still locked. Null when the file is not a PFX. */
export function keysInPfx(bytes: Buffer): Buffer[] | null {
  try {
    const [version, safe] = children(parseOne(bytes));
    if (version?.tag !== 0x02 || version.content.length !== 1 || version.content[0] !== 3 || !safe) return null;
    const [type, wrapped] = children(safe);
    if (oid(type) !== PLAIN_DATA || !wrapped) return null;
    const keys: Buffer[] = [];
    for (const part of children(parseOne(octets(parseOne(wrapped.content))))) {
      const [kind, body] = children(part);
      if (oid(kind) !== PLAIN_DATA || !body) continue;
      for (const bag of children(parseOne(octets(parseOne(body.content))))) {
        const [bagType, value] = children(bag);
        if (value && (oid(bagType) === KEY_BAG || oid(bagType) === LOCKED_KEY_BAG)) keys.push(parseOne(value.content).raw);
      }
    }
    return keys;
  } catch {
    return null;
  }
}

/** The algorithm that signed a certificate, as hex. */
export function signatureAlgorithm(certificate: Buffer): string {
  try {
    const algorithm = children(parseOne(certificate))[1];
    return algorithm ? oid(children(algorithm)[0]) : "";
  } catch {
    return "";
  }
}
