/**
 * The archive of an exported site package: safe entry names, then a `.zip` or
 * a `.tar.gz` with the same files. It runs in the browser, so it uses only
 * typed arrays and `CompressionStream`, and no Node module.
 */

export type ArchiveFormat = "zip" | "tar.gz";
export const ARCHIVE_FORMATS: readonly ArchiveFormat[] = ["zip", "tar.gz"];

export type ArchiveFile = { path: string; bytes: Uint8Array<ArrayBuffer>; mtimeMs: number };

const encoder = new TextEncoder();
const MAX_ZIP_BYTES = 0xffff_ffff;
const MAX_ZIP_FILES = 0xffff;
const MAX_NAME_BYTES = 240;

/** Names Windows keeps for devices, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;

function clipBytes(text: string, max: number): string {
  if (encoder.encode(text).length <= max) return text;
  let out = "";
  let size = 0;
  for (const char of text) {
    size += encoder.encode(char).length;
    if (size > max) break;
    out += char;
  }
  return out;
}

/** One folder or file name that Windows, macOS, and Linux all accept. */
export function safeSegment(name: string, fallback = "file"): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "-")
    .replace(/[. ]+$/, "")
    .trim();
  const text = cleaned && !/^\.+$/.test(cleaned) ? cleaned : fallback;
  return RESERVED.test(text) ? `_${text}` : text;
}

/** A site or package name as the archive's top folder and file name. */
export function archiveStem(name: string): string {
  return clipBytes(safeSegment(name, "Site package"), 80).replace(/[. ]+$/, "");
}

export type NameList = {
  /**
   * Take a path, or the nearest free one. `suffix` is the part that has to
   * stay at the end, such as `.racks.json`, so a number goes before it.
   */
  take: (path: string, suffix: string) => string;
};

/** Hands out entry names that stay different when letter case is ignored. */
export function archiveNames(): NameList {
  const files = new Set<string>();
  const folders = new Set<string>();
  const parents = (key: string) => key.split("/").slice(0, -1).map((_part, index, all) => all.slice(0, index + 1).join("/"));
  const free = (key: string) => !files.has(key) && !folders.has(key) && !parents(key).some((folder) => files.has(folder));
  return {
    take(path, suffix) {
      const parts = path.split("/").filter(Boolean).map((part) => safeSegment(part));
      const last = parts.pop() ?? "file";
      const ending = last.toLowerCase().endsWith(suffix.toLowerCase()) ? last.slice(last.length - suffix.length) : suffix;
      const whole = last.slice(0, last.length - (last.toLowerCase().endsWith(suffix.toLowerCase()) ? suffix.length : 0));
      const stem = clipBytes(whole, MAX_NAME_BYTES - encoder.encode(ending).length - 6);
      const dir = parts.map((part) => clipBytes(part, MAX_NAME_BYTES)).join("/");
      for (let count = 1; ; count += 1) {
        const name = `${stem}${count === 1 ? "" : ` (${count})`}${ending}`;
        const candidate = dir ? `${dir}/${name}` : name;
        const key = candidate.toLowerCase();
        if (!free(key)) continue;
        files.add(key);
        for (const folder of parents(key)) folders.add(folder);
        return candidate;
      }
    },
  };
}

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      crcTable[index] = value >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function compress(parts: readonly Uint8Array<ArrayBuffer>[], format: "deflate-raw" | "gzip"): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([...parts]).stream().pipeThrough(new CompressionStream(format) as unknown as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>);
  return new Uint8Array(await new Response(stream as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer());
}

/** Date and time in the two 16-bit fields a zip uses, in local time. */
function dosTime(ms: number): { date: number; time: number } {
  const at = new Date(ms);
  if (!(at.getFullYear() >= 1980 && at.getFullYear() <= 2107)) return { date: 0x21, time: 0 };
  return {
    date: ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
    time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
  };
}

function record(size: number, write: (view: DataView) => void): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  write(new DataView(bytes.buffer));
  return bytes;
}

export async function zipArchive(files: readonly ArchiveFile[]): Promise<Uint8Array<ArrayBuffer>[]> {
  if (files.length > MAX_ZIP_FILES) throw new Error("This package has too many files for a .zip. Use .tar.gz.");
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path);
    const { date, time } = dosTime(file.mtimeMs);
    const crc = crc32(file.bytes);
    // A PNG is compressed already.
    const packed = /\.png$/i.test(file.path) ? file.bytes : await compress([file.bytes], "deflate-raw");
    const stored = packed.length >= file.bytes.length;
    const data = stored ? file.bytes : packed;
    if (offset + data.length > MAX_ZIP_BYTES) throw new Error("This package is too large for a .zip. Use .tar.gz.");
    // Shared by the local header and the directory: version, UTF-8 names, method, time, date, sizes, name length.
    const common = (view: DataView, at: number) => {
      view.setUint16(at, 20, true);
      view.setUint16(at + 2, 0x0800, true);
      view.setUint16(at + 4, stored ? 0 : 8, true);
      view.setUint16(at + 6, time, true);
      view.setUint16(at + 8, date, true);
      view.setUint32(at + 10, crc, true);
      view.setUint32(at + 14, data.length, true);
      view.setUint32(at + 18, file.bytes.length, true);
      view.setUint16(at + 22, name.length, true);
    };
    const local = record(30, (view) => {
      view.setUint32(0, 0x04034b50, true);
      common(view, 4);
    });
    const start = offset;
    directory.push(
      record(46, (view) => {
        view.setUint32(0, 0x02014b50, true);
        view.setUint16(4, 0x0314, true);
        common(view, 6);
        // A regular file, read and write for its owner and read for others.
        view.setUint32(38, (0o100644 << 16) >>> 0, true);
        view.setUint32(42, start, true);
      }),
      name,
    );
    parts.push(local, name, data);
    offset += local.length + name.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  if (offset + size > MAX_ZIP_BYTES) throw new Error("This package is too large for a .zip. Use .tar.gz.");
  return [
    ...parts,
    ...directory,
    record(22, (view) => {
      view.setUint32(0, 0x06054b50, true);
      view.setUint16(8, files.length, true);
      view.setUint16(10, files.length, true);
      view.setUint32(12, size, true);
      view.setUint32(16, offset, true);
    }),
  ];
}

const BLOCK = 512;

function tarHeader(name: string, size: number, mtimeMs: number, type: "0" | "x"): Uint8Array<ArrayBuffer> {
  const block = new Uint8Array(BLOCK);
  const put = (text: string, at: number) => block.set(encoder.encode(text), at);
  const octal = (value: number, length: number) => `${Math.floor(value).toString(8).padStart(length - 1, "0")}\0`;
  put(name, 0);
  put(octal(0o644, 8), 100);
  put(octal(0, 8), 108);
  put(octal(0, 8), 116);
  put(octal(size, 12), 124);
  put(octal(Math.max(0, mtimeMs / 1000), 12), 136);
  put("        ", 148);
  put(type, 156);
  put("ustar\0", 257);
  put("00", 263);
  let sum = 0;
  for (const byte of block) sum += byte;
  put(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return block;
}

function padding(size: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array((BLOCK - (size % BLOCK)) % BLOCK);
}

/** `<length> path=<name>\n`, where the length counts itself. */
function paxPath(path: string): Uint8Array<ArrayBuffer> {
  const body = encoder.encode(` path=${path}\n`).length;
  let length = body + String(body).length;
  length = body + String(length).length;
  return encoder.encode(`${length} path=${path}\n`);
}

export async function tarGzArchive(files: readonly ArchiveFile[]): Promise<Uint8Array<ArrayBuffer>[]> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  files.forEach((file, index) => {
    const plain = /^[\x20-\x7e]{1,100}$/.test(file.path);
    if (!plain) {
      // Every current tar reads the full name from the extended header. An older one still gets a usable name.
      const pax = paxPath(file.path);
      parts.push(tarHeader(`PaxHeader/${index + 1}`, pax.length, file.mtimeMs, "x"), pax, padding(pax.length));
    }
    parts.push(tarHeader(plain ? file.path : `file-${index + 1}`, file.bytes.length, file.mtimeMs, "0"), file.bytes, padding(file.bytes.length));
  });
  parts.push(new Uint8Array(BLOCK * 2));
  return [await compress(parts, "gzip")];
}

export function buildArchive(files: readonly ArchiveFile[], format: ArchiveFormat): Promise<Uint8Array<ArrayBuffer>[]> {
  return format === "zip" ? zipArchive(files) : tarGzArchive(files);
}
