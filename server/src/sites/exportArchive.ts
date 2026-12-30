/**
 * Exports a site package for the API, the CLI, and MCP. The archive is made
 * by the same code as Export in the app: `client/dist/site-export.html` runs
 * in the headless browser that already makes PNG renders.
 *
 * The page never reaches a server. Every request it makes is answered here,
 * from the built client files and from the library, and anything else is
 * refused. So the export needs no port, no token, and no network.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { HTTPRequest, Page } from "puppeteer";
import { REPO_ROOT } from "../paths.js";
import { browser } from "../renderDiagram.js";
import { httpFail } from "../storage.js";
import { getVersionInfo } from "../updates/versionInfo.js";
import { ARCHIVE_FORMATS, type ArchiveFormat } from "./archive.js";
import { isSitePath } from "./model.js";
import { listCompanions, readCompanion, readOriginal } from "./overview.js";
import { readSite } from "./store.js";

const ORIGIN = "http://localhost";
const PAGE = "/site-export.html";
const PART_BYTES = 3 * 1024 * 1024;
const POLL_MS = 150;
const MAX_MS = 15 * 60_000;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

export type SiteArchive = { fileName: string; format: ArchiveFormat; bytes: Buffer; problems: { path: string; message: string }[] };

export type SiteArchiveOptions = { path?: unknown; format?: unknown; originals?: unknown; data?: unknown };

type RunnerState =
  | { state: "running" }
  | { state: "failed"; message: string }
  | { state: "done"; fileName: string; size: number; problems: { path: string; message: string }[] };

let chain: Promise<unknown> = Promise.resolve();

/** One export at a time. An export holds every copy in memory while it runs. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}

function clientDist(): string {
  return path.join(REPO_ROOT, "client", "dist");
}

function flag(value: unknown, name: string, fallback: boolean): boolean {
  if (value == null || value === "") return fallback;
  if (value === true || value === "1" || value === "true") return true;
  if (value === false || value === "0" || value === "false") return false;
  throw httpFail(400, `${name} must be 1 or 0.`, "invalid");
}

type Answer = { status: number; contentType: string; body: Buffer; headers?: Record<string, string> };

const NOT_FOUND: Answer = { status: 404, contentType: "application/json", body: Buffer.from('{"error":"Not found","code":"not_found"}') };

async function libraryAnswer(url: URL): Promise<Answer> {
  const query = url.searchParams;
  if (url.pathname === "/api/sites/data-files") {
    return { status: 200, contentType: "application/json", body: Buffer.from(JSON.stringify({ files: await listCompanions(query.get("path")) })) };
  }
  const file =
    url.pathname === "/api/sites/original"
      ? await readOriginal(query.get("path"))
      : url.pathname === "/api/sites/data-file"
        ? await readCompanion(query.get("diagram"), query.get("path"))
        : null;
  if (!file) return NOT_FOUND;
  return { status: 200, contentType: "application/octet-stream", body: file.bytes, headers: { "X-Saved-At": String(file.mtimeMs) } };
}

/** Files of the built client, and nothing beside or above it. */
async function clientAnswer(pathname: string): Promise<Answer> {
  const root = clientDist();
  const file = path.resolve(root, `.${decodeURIComponent(pathname)}`);
  const contentType = CONTENT_TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(root + path.sep) || !contentType) return NOT_FOUND;
  return { status: 200, contentType, body: await fs.readFile(file) };
}

async function answer(request: HTTPRequest): Promise<void> {
  if (request.url().startsWith("data:") || request.url().startsWith("blob:")) {
    await request.continue();
    return;
  }
  const url = new URL(request.url());
  if (url.origin !== ORIGIN || request.method() !== "GET") {
    await request.abort("blockedbyclient");
    return;
  }
  let found: Answer;
  try {
    found = await (url.pathname.startsWith("/api/") ? libraryAnswer(url) : clientAnswer(url.pathname));
  } catch {
    // Missing, locked by the system, or not a document. The page treats each as unreadable.
    found = NOT_FOUND;
  }
  await request.respond(found);
}

async function run(page: Page, input: Record<string, unknown>, signal?: AbortSignal): Promise<Extract<RunnerState, { state: "done" }>> {
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    // The page can close while a request is open. Nothing is left to answer then.
    void answer(request).catch(() => undefined);
  });
  await page.goto(`${ORIGIN}${PAGE}`, { waitUntil: "load" });
  const ready = await page.evaluate((value) => {
    const runner = (globalThis as unknown as { nerdgramSiteExport?: { start: (input: unknown) => void } }).nerdgramSiteExport;
    runner?.start(value);
    return Boolean(runner);
  }, input);
  if (!ready) throw httpFail(503, "The site package export could not start.", "renderer");
  const until = Date.now() + MAX_MS;
  for (;;) {
    if (signal?.aborted) throw httpFail(499, "The export was canceled.", "canceled");
    if (Date.now() > until) throw httpFail(503, "The site package export took too long.", "renderer");
    const state = (await page.evaluate(() => (globalThis as unknown as { nerdgramSiteExport: { state: () => unknown } }).nerdgramSiteExport.state())) as RunnerState;
    if (state.state === "done") return state;
    if (state.state === "failed") throw httpFail(500, `The site package could not be exported. ${state.message}`, "renderer");
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** Make the archive of a saved package. The library is only read. */
export async function exportSiteArchive(options: SiteArchiveOptions, signal?: AbortSignal): Promise<SiteArchive> {
  if (typeof options.path !== "string" || !options.path.trim()) throw httpFail(400, "path is required", "invalid");
  if (!isSitePath(options.path)) throw httpFail(400, "A site package path ends in .site.json.", "invalid");
  const format = options.format == null || options.format === "" ? "zip" : options.format;
  if (!ARCHIVE_FORMATS.includes(format as ArchiveFormat)) throw httpFail(400, `format must be ${ARCHIVE_FORMATS.join(" or ")}.`, "invalid");
  const originals = flag(options.originals, "originals", true);
  const companions = flag(options.data, "data", false);
  const site = await readSite(options.path);
  try {
    await fs.access(path.join(clientDist(), PAGE));
  } catch {
    throw httpFail(503, "This server has no built client, which makes the copies. Run npm run build, or export from the app.", "renderer");
  }
  const input = { document: site.document, path: site.path, format, originals, companions, release: getVersionInfo().version };
  return enqueue(async () => {
    if (signal?.aborted) throw httpFail(499, "The export was canceled.", "canceled");
    const page = await (await browser()).newPage();
    try {
      const done = await run(page, input, signal);
      const parts: Buffer[] = [];
      for (let start = 0; start < done.size; start += PART_BYTES) {
        const part = await page.evaluate(
          (from, length) => (globalThis as unknown as { nerdgramSiteExport: { part: (from: number, length: number) => string } }).nerdgramSiteExport.part(from, length),
          start,
          PART_BYTES,
        );
        parts.push(Buffer.from(part, "base64"));
      }
      return { fileName: done.fileName, format: format as ArchiveFormat, bytes: Buffer.concat(parts), problems: done.problems };
    } finally {
      await page.close().catch(() => undefined);
    }
  });
}

export function archiveContentType(format: ArchiveFormat): string {
  return format === "zip" ? "application/zip" : "application/gzip";
}
