/**
 * Diagram health for the tool documents: cable maps, circuit inventories,
 * change runbooks, rack elevations, IP and VLAN plans, and site packages. The
 * checks are the ones each editor shows. This file adds the library-wide pass,
 * its cache, and the place in the document each warning is about.
 *
 * A pass reads folders and file times first. A document is read and checked
 * again only when it changed, or when a document of a kind it is checked
 * against did, in NerdGram or outside it.
 */
import fs from "node:fs/promises";
import { todayDay } from "./circuits/grid.js";
import {
  documentDiagnostics,
  invalidDocument,
  type DocumentDiagnostic,
  type DocumentFindings,
  type DocumentHealthPass,
  type DocumentHealthSummary,
  type RawWarning,
} from "./documentDiagnostics.js";
import { resolveSafePath } from "./paths.js";
import { readSite } from "./sites/store.js";
import { CHECKED_AGAINST, documentLibrary, kindStamps, listDocumentFiles, type DocumentFile, type DocumentLibrary } from "./documentLibrary.js";
import { documentWarningsMuted, type MutableWarnings } from "./documentMute.js";
import { errnoFrom, reportUnreadable } from "./readError.js";
import { documentWarnings, requireToolPath } from "./toolDocuments.js";
import type { ToolKind } from "./toolKinds.js";

type Checked = { diagnostics: DocumentDiagnostic[]; muted: boolean };

/**
 * Check one document. A file that opens but is not valid is one error. A file
 * the disk would not give up rejects, for the caller to list as unreadable.
 */
async function checkDocument(kind: ToolKind, filePath: string, library: DocumentLibrary): Promise<Checked> {
  let document: unknown;
  try {
    document = (await library.read(kind, filePath)).document;
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400 && !errnoFrom(err)) {
      return { diagnostics: [invalidDocument((err as Error).message)], muted: false };
    }
    throw err;
  }
  if (documentWarningsMuted(document as MutableWarnings)) return { diagnostics: [], muted: true };
  const raw = (await documentWarnings(kind, document, filePath, library)) as RawWarning[];
  return { diagnostics: documentDiagnostics(kind, document, raw), muted: false };
}

/** The findings for one saved document, for the API, the CLI, and MCP. A missing file rejects with 404. */
export async function lintDocument(filePath: string): Promise<DocumentFindings & { muted: boolean }> {
  const target = requireToolPath(filePath);
  return { path: target.path, kind: target.kind, ...(await checkDocument(target.kind, target.path, documentLibrary())) };
}

const rows = new Map<string, Checked & { key: string }>();
let last: DocumentHealthPass | null = null;
let tail: Promise<unknown> = Promise.resolve();

export function clearDocumentHealthCache(): void {
  rows.clear();
  last = null;
}

/** The state of every file a site package links, diagrams included. A package that cannot be read has its own error. */
async function siteLinkStamps(sitePath: string): Promise<string> {
  try {
    const { document } = await readSite(sitePath);
    const stamps = await Promise.all(
      document.links.map((link) =>
        fs.stat(resolveSafePath(link.path)).then(
          (stat) => `${stat.mtimeMs}:${stat.size}`,
          () => "missing",
        ),
      ),
    );
    return stamps.join(",");
  } catch {
    return "error";
  }
}

async function execute(): Promise<DocumentHealthPass> {
  const files = await listDocumentFiles();
  const stamps = kindStamps(files);
  const keyOf = async (file: DocumentFile) =>
    // Contract dates move with the day.
    [file.stamp, file.kind === "circuits" ? todayDay() : file.kind === "sites" ? await siteLinkStamps(file.path) : "", ...CHECKED_AGAINST[file.kind].map((kind) => stamps[kind])].join("\n");
  const library = documentLibrary(files);
  const pass: DocumentHealthPass = { checked: files.length, relinted: 0, items: [], unreadable: [], muted: [] };
  const seen = new Set<string>();
  for (const file of files) {
    seen.add(file.path);
    const key = await keyOf(file);
    let row = rows.get(file.path);
    if (!row || row.key !== key || file.stamp === "error") {
      rows.delete(file.path);
      try {
        row = { key, ...(await checkDocument(file.kind, file.path, library)) };
      } catch (err) {
        pass.unreadable.push(reportUnreadable(file.path, err));
        continue;
      }
      pass.relinted += 1;
      rows.set(file.path, row);
    }
    if (row.muted) pass.muted.push(file.path);
    if (row.diagnostics.length > 0) pass.items.push({ path: file.path, kind: file.kind, diagnostics: row.diagnostics });
  }
  for (const known of [...rows.keys()]) if (!seen.has(known)) rows.delete(known);
  last = pass;
  return pass;
}

/** Check every document. Passes run one at a time, so two requests cannot mix their results. */
export function lintDocuments(): Promise<DocumentHealthPass> {
  const run = tail.then(execute, execute);
  tail = run.catch(() => undefined);
  return run;
}

/**
 * Counts for the sidebar and the cards. Null until a pass has run, as for
 * diagrams. After that the changed documents are checked again first.
 */
export async function documentHealthSummary(): Promise<DocumentHealthSummary | null> {
  if (!last) return null;
  const pass = await lintDocuments();
  const muted = new Set(pass.muted);
  let errors = 0;
  let warnings = 0;
  const items = pass.items.map((item) => {
    const itemErrors = item.diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
    const itemWarnings = item.diagnostics.length - itemErrors;
    errors += itemErrors;
    warnings += itemWarnings;
    return { path: item.path, errors: itemErrors, warnings: itemWarnings, muted: muted.has(item.path) };
  });
  return { checked: pass.checked, errors, warnings, unreadable: pass.unreadable.length, muted: pass.muted.length, items };
}
