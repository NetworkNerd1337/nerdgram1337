/**
 * A small tar reader and writer, so a backup is a standard `.tar.gz` that any
 * archive tool opens. Only regular files are written. Links, devices, and
 * folders in an archive are skipped on read.
 */

const BLOCK = 512;
const MAX_OCTAL_SIZE = 0o77777777777;
/** Far above any library file. A size past this is a damaged header. */
const MAX_META_BYTES = 1024 * 1024;

export type TarEntry = { path: string; size: number; mtimeMs: number };

function padding(size: number): Buffer {
  const rest = size % BLOCK;
  return rest === 0 ? Buffer.alloc(0) : Buffer.alloc(BLOCK - rest);
}

function octal(value: number, length: number): string {
  return `${value.toString(8).padStart(length - 1, "0")}\0`;
}

function header(name: string, size: number, mtimeMs: number, type: "0" | "x"): Buffer {
  const block = Buffer.alloc(BLOCK);
  block.write(name, 0, 100, "utf8");
  block.write(octal(0o600, 8), 100, "latin1");
  block.write(octal(0, 8), 108, "latin1");
  block.write(octal(0, 8), 116, "latin1");
  block.write(octal(Math.min(size, MAX_OCTAL_SIZE), 12), 124, "latin1");
  block.write(octal(Math.max(0, Math.floor(mtimeMs / 1000)), 12), 136, "latin1");
  block.write("        ", 148, "latin1");
  block.write(type, 156, "latin1");
  block.write("ustar\0", 257, "latin1");
  block.write("00", 263, "latin1");
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "latin1");
  return block;
}

/** `<length> key=value\n`, where the length counts itself. */
function paxRecord(key: string, value: string): string {
  const body = ` ${key}=${value}\n`;
  const bytes = Buffer.byteLength(body);
  let length = bytes + String(bytes).length;
  length = bytes + String(length).length;
  return `${length}${body}`;
}

/** The header blocks for one file. A long or non-ASCII name gets an extended header. */
export function tarHeader(entry: TarEntry): Buffer {
  const records: string[] = [];
  if (Buffer.byteLength(entry.path) > 100 || !/^[\x20-\x7e]*$/.test(entry.path)) records.push(paxRecord("path", entry.path));
  if (entry.size > MAX_OCTAL_SIZE) records.push(paxRecord("size", String(entry.size)));
  const plain = header(records.length > 0 ? "file" : entry.path, entry.size, entry.mtimeMs, "0");
  if (records.length === 0) return plain;
  const body = Buffer.from(records.join(""), "utf8");
  return Buffer.concat([header("PaxHeader", body.length, entry.mtimeMs, "x"), body, padding(body.length), plain]);
}

export function tarPadding(size: number): Buffer {
  return padding(size);
}

export function tarEnd(): Buffer {
  return Buffer.alloc(BLOCK * 2);
}

export class DamagedArchive extends Error {
  constructor(message = "The archive is damaged.") {
    super(message);
    this.name = "DamagedArchive";
  }
}

class Reader {
  private readonly source: AsyncIterator<Buffer>;
  private held: Buffer = Buffer.alloc(0);

  constructor(stream: AsyncIterable<Buffer>) {
    this.source = stream[Symbol.asyncIterator]();
  }

  /** Up to `max` bytes, or null at the end of the stream. */
  async some(max: number): Promise<Buffer | null> {
    while (this.held.length === 0) {
      const next = await this.source.next();
      if (next.done) return null;
      this.held = next.value;
    }
    const part = this.held.subarray(0, max);
    this.held = this.held.subarray(part.length);
    return part;
  }

  async exactly(size: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let left = size;
    while (left > 0) {
      const part = await this.some(left);
      if (!part) throw new DamagedArchive("The archive ends too early.");
      parts.push(part);
      left -= part.length;
    }
    return parts.length === 1 ? parts[0]! : Buffer.concat(parts);
  }

  async close(): Promise<void> {
    await this.source.return?.();
  }
}

function text(block: Buffer, start: number, length: number): string {
  const field = block.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.subarray(0, end === -1 ? length : end).toString("utf8");
}

function number(block: Buffer, start: number, length: number): number {
  const raw = text(block, start, length).trim();
  if (!/^[0-7]*$/.test(raw)) throw new DamagedArchive();
  return raw ? Number.parseInt(raw, 8) : 0;
}

function parsePax(body: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  let at = 0;
  while (at < body.length) {
    const space = body.indexOf(0x20, at);
    const length = space === -1 ? Number.NaN : Number(body.subarray(at, space).toString("latin1"));
    if (!Number.isInteger(length) || length <= space - at || at + length > body.length) throw new DamagedArchive();
    const record = body.subarray(space + 1, at + length - 1).toString("utf8");
    const split = record.indexOf("=");
    if (split > 0) out.set(record.slice(0, split), record.slice(split + 1));
    at += length;
  }
  return out;
}

/** The parts of one file. Whatever the visitor does not read is skipped. */
export type TarBody = AsyncIterable<Buffer>;

/**
 * Visit every regular file in order. Return false from `visit` to stop early.
 * Throws DamagedArchive when a header is wrong or the end marker is missing.
 */
export async function readTar(
  stream: AsyncIterable<Buffer>,
  visit: (entry: TarEntry, body: TarBody) => Promise<boolean | void>,
): Promise<void> {
  const reader = new Reader(stream);
  let extended = new Map<string, string>();
  let longName = "";
  try {
    for (;;) {
      const block = await reader.exactly(BLOCK);
      if (block.every((byte) => byte === 0)) {
        // Read to the end, so gzip checks its own checksum over the whole archive.
        while (await reader.some(BLOCK * 128)) { /* nothing past the marker is used */ }
        return;
      }
      let sum = 0;
      for (let index = 0; index < BLOCK; index += 1) sum += index >= 148 && index < 156 ? 0x20 : block[index]!;
      if (sum !== number(block, 148, 8)) throw new DamagedArchive();
      const type = text(block, 156, 1);
      const paxSize = extended.get("size");
      const size = paxSize ? Number(paxSize) : number(block, 124, 12);
      if (!Number.isSafeInteger(size) || size < 0) throw new DamagedArchive();

      if (type === "x" || type === "L" || type === "g") {
        if (size > MAX_META_BYTES) throw new DamagedArchive();
        const body = await reader.exactly(size);
        await reader.exactly(padding(size).length);
        if (type === "x") extended = parsePax(body);
        else if (type === "L") longName = text(body, 0, body.length);
        continue;
      }

      const prefix = text(block, 345, 155);
      const short = text(block, 0, 100);
      const entry: TarEntry = {
        path: extended.get("path") ?? (longName || (prefix ? `${prefix}/${short}` : short)),
        size,
        mtimeMs: number(block, 136, 12) * 1000,
      };
      extended = new Map();
      longName = "";

      let left = size;
      const body: TarBody = {
        async *[Symbol.asyncIterator]() {
          while (left > 0) {
            const part = await reader.some(left);
            if (!part) throw new DamagedArchive("The archive ends too early.");
            left -= part.length;
            yield part;
          }
        },
      };
      if (type === "" || type === "0") {
        if ((await visit(entry, body)) === false) return;
      }
      for await (const _ of body) { /* skip what the visitor left */ }
      await reader.exactly(padding(size).length);
    }
  } finally {
    await reader.close().catch(() => undefined);
  }
}
