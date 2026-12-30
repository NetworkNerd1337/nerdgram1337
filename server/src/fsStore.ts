import fs from "node:fs/promises";
import path from "node:path";
import { isCableMapPath } from "./cableMap/model.js";
import { isCircuitInventoryPath } from "./circuits/model.js";
import { isRunbookPath, normalizeRunbook } from "./runbooks/model.js";
import { clearRunRecord, hasRunRecord } from "./runbooks/run.js";
import { isRacksPath } from "./racks/model.js";
import { isIpPlanPath } from "./ipplans/model.js";
import { isSitePath } from "./sites/model.js";
import { withLinkedDocumentRewrites } from "./linkedDocuments.js";
import { assertDataWritable, noteTreeSkip, skippedStatCode } from "./dataHealth.js";
import { invalidateDiagramLint } from "./diagramLintCache.js";
import { reportUnreadable, warnUnreadable, type UnreadableDiagram } from "./readError.js";
import { isSafeDataPath, replaceTopologyPath } from "./diagramData.js";
import { siblingNetworkPath } from "./exporters/resolve.js";
import {
  applyExternalDataRepairs,
  dataKeptMessage,
  diagramsUsingDataFile,
  existingCompanions,
  externalDataRepairs,
  parkDataFiles,
  relocateCompanions,
  rewriteSourcePrefix,
  unparkDataFiles,
  copyCompanionsBeside,
  copyFolderCompanions,
  type DataFileMove,
  type KeptDataFile,
} from "./diagramCompanions.js";
import {
  inboundLinkFiles,
  indexDiagramLinks,
  linksFor,
  planLinkRewrites,
  planRepairRewrites,
  type DiagramLinkEnds,
  type LinkRepairPlan,
  type LinkRepairSuggestion,
} from "./diagramLinks.js";
import {
  forgetDiagramSighting,
  moveDiagramSighting,
  noteDiagramSighting,
  observeDiagramSightings,
  setPendingRepairs,
  type PendingRename,
} from "./diagramSightings.js";
import { rewriteFavoritePaths } from "./favorites.js";
import { diagramHasLayers, diagramMetaFrom, type DiagramMeta } from "./frontMatter.js";
import { readRevision, relocateHistory, snapshotPrevious } from "./history.js";
import { assertUnlocked, assertWriteAllowed, isPathLocked, relocateLocks } from "./locks.js";
import {
  ensureDataRoot,
  META_DIR_NAME,
  resolveSafePath,
  toRelativePath,
} from "./paths.js";
import { rethrowKnownReadError } from "./readFailure.js";
import { textFiles } from "./textFile.js";
import { moveToTrash } from "./trash.js";
import { dropThumbnail, relocateThumbnails } from "./thumbnails.js";
import {
  atomicWriteText,
  evaluateWrite,
  hashContent,
  httpFail,
  normalizeRelative,
  trimSlashes,
  pathExists,
  resolveAvailablePath,
  type DiskState,
  type WriteBaseline,
} from "./storage.js";
import { noteSync } from "./sync/note.js";

export type { TrashItem } from "./trash.js";
export { getBookmarks, getFavorites, setBookmarks, setFavorites, toggleFavorite } from "./favorites.js";

export type TreeNode = {
  name: string;
  path: string;
  type: "file" | "folder";
  mtimeMs: number;
  size?: number;
  /** True when this diagram has layered views turned on. Folders omit it. */
  layers?: boolean;
  children?: TreeNode[];
};

export type WriteOptions = WriteBaseline & {
  lockToken?: string | null;
};

const DIAGRAM_EXT = ".mmd";

function isDiagramFile(name: string): boolean {
  return name.toLowerCase().endsWith(DIAGRAM_EXT);
}

/** Null when a file rename or copy keeps a legal extension. Diagrams stay .mmd. Cable maps stay .cablemap.json. Circuit inventories stay .circuits.json. Change runbooks stay .runbook.json. Rack elevations stay .racks.json. IP and VLAN plans stay .ipplan.json. Site packages stay .site.json. */
export function libraryFileExtensionError(fromPath: string, toPath: string): string | null {
  if (isSitePath(fromPath)) {
    if (!isSitePath(toPath)) return "Site packages use the .site.json extension.";
    const base = toPath.split("/").pop() ?? "";
    if (/\.mmd\.site\.json$/i.test(base)) return "Site packages are not .mmd files.";
    return null;
  }
  if (isIpPlanPath(fromPath)) {
    if (!isIpPlanPath(toPath)) return "IP and VLAN plans use the .ipplan.json extension.";
    const base = toPath.split("/").pop() ?? "";
    if (/\.mmd\.ipplan\.json$/i.test(base)) return "IP and VLAN plans are not .mmd files.";
    return null;
  }
  if (isRacksPath(fromPath)) {
    if (!isRacksPath(toPath)) return "Rack elevations use the .racks.json extension.";
    const base = toPath.split("/").pop() ?? "";
    if (/\.mmd\.racks\.json$/i.test(base)) return "Rack elevations are not .mmd files.";
    return null;
  }
  if (isRunbookPath(fromPath)) {
    if (!isRunbookPath(toPath)) return "Change runbooks use the .runbook.json extension.";
    const base = toPath.split("/").pop() ?? "";
    if (/\.mmd\.runbook\.json$/i.test(base)) return "Change runbooks are not .mmd files.";
    return null;
  }
  if (isCircuitInventoryPath(fromPath)) {
    if (!isCircuitInventoryPath(toPath)) return "Circuit inventories use the .circuits.json extension.";
    const base = toPath.split("/").pop() ?? "";
    if (/\.mmd\.circuits\.json$/i.test(base)) return "Circuit inventories are not .mmd files.";
    return null;
  }
  if (isCableMapPath(fromPath)) {
    if (!isCableMapPath(toPath)) return "Cable maps use the .cablemap.json extension.";
    const base = toPath.split("/").pop() ?? "";
    if (/\.mmd\.cablemap\.json$/i.test(base)) return "Cable maps are not .mmd files.";
    return null;
  }
  return isDiagramFile(toPath) ? null : "Diagram files must use .mmd extension";
}

async function readDirSafe(dir: string): Promise<string[]> {
  try {
    return await fs.readdir(dir);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return [];
    throw err;
  }
}

export async function buildTree(relativePath = ""): Promise<TreeNode[]> {
  ensureDataRoot();
  const abs = resolveSafePath(relativePath || ".");
  const entries = await readDirSafe(abs);
  const nodes: TreeNode[] = [];

  for (const name of entries) {
    if (name === META_DIR_NAME || name.startsWith(".")) continue;
    const childAbs = path.join(abs, name);
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      const link = await fs.lstat(childAbs);
      stat = link.isSymbolicLink() ? await fs.stat(childAbs) : link;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (skippedStatCode(code)) {
        noteTreeSkip(path.posix.join(relativePath, name), code ?? "");
        continue;
      }
      throw err;
    }
    const rel = toRelativePath(childAbs);

    if (stat.isDirectory()) {
      nodes.push({
        name,
        path: rel,
        type: "folder",
        mtimeMs: stat.mtimeMs,
        children: await buildTree(rel),
      });
    } else if (stat.isFile() && isDiagramFile(name)) {
      let layers = false;
      try {
        layers = diagramHasLayers((await readFile(rel)).content);
      } catch {
        layers = false;
      }
      nodes.push({
        name,
        path: rel,
        type: "file",
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        layers,
      });
    }
  }

  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return nodes;
}

function flattenFiles(nodes: TreeNode[]): TreeNode[] {
  const files: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "folder") {
      if (node.children) files.push(...flattenFiles(node.children));
    } else {
      files.push(node);
    }
  }
  return files;
}

/** A read failure that a library listing can skip. A programming error still throws. */
export function skippedUnreadable(filePath: string, err: unknown): UnreadableDiagram | null {
  if (!err || typeof err !== "object") return null;
  const status = "status" in err ? (err as { status?: unknown }).status : undefined;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const errno = (err as NodeJS.ErrnoException).code;
  const skip =
    (status === 500 && code === "unreadable") ||
    status === 404 ||
    code === "not_found" ||
    errno === "EACCES" ||
    errno === "EPERM" ||
    errno === "EIO" ||
    errno === "EBUSY" ||
    errno === "ETIMEDOUT" ||
    errno === "ENOENT";
  if (!skip) return null;
  return reportUnreadable(filePath, err);
}

/** Parsed front matter for every diagram. An unreadable file is listed, not fatal. */
export async function listDiagramMeta(): Promise<{ diagrams: DiagramMeta[]; unreadable: UnreadableDiagram[] }> {
  const files = flattenFiles(await buildTree());
  const diagrams: DiagramMeta[] = [];
  const unreadable: UnreadableDiagram[] = [];
  for (const file of files) {
    try {
      const content = await readFile(file.path);
      diagrams.push(diagramMetaFrom(content.path, content.content));
    } catch (err) {
      const skipped = skippedUnreadable(file.path, err);
      if (!skipped) throw err;
      unreadable.push(skipped);
    }
  }
  return { diagrams, unreadable };
}

/** A missing folder is 404. A file path is 400 and the message has no absolute path. */
export async function assertExistingFolder(relativePath = ""): Promise<void> {
  if (!relativePath) return;
  const abs = resolveSafePath(relativePath);
  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") throw httpFail(code === "ENOTDIR" ? 400 : 404, code === "ENOTDIR" ? "That path is a file, not a folder." : "Not found", code === "ENOTDIR" ? "invalid" : "not_found");
    throw err;
  }
  if (!stat.isDirectory()) throw httpFail(400, "That path is a file, not a folder.", "invalid");
}

export async function listFolder(relativePath = ""): Promise<{
  path: string;
  folders: TreeNode[];
  files: TreeNode[];
}> {
  await assertExistingFolder(relativePath);
  const tree = await buildTree(relativePath || ".");
  return {
    path: relativePath || "",
    folders: tree.filter((node) => node.type === "folder"),
    files: tree.filter((node) => node.type === "file"),
  };
}

async function readDisk(abs: string): Promise<DiskState> {
  try {
    const stat = await fs.stat(abs);
    if (!stat.isFile()) throw httpFail(400, "Not a diagram file", "invalid");
    const content = await textFiles.read(abs);
    return {
      exists: true,
      content,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      hash: hashContent(content),
    };
  } catch (err) {
    if (err && typeof err === "object" && "status" in err) throw err;
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { exists: false };
    rethrowKnownReadError(path.basename(abs), err);
    throw err;
  }
}

function requireDiagram(relativePath: string): string {
  const normalized = normalizeRelative(relativePath);
  if (!isDiagramFile(normalized)) {
    throw httpFail(400, "Only .mmd diagram files are supported", "invalid");
  }
  return normalized;
}

function isInsideFolder(folderRel: string, candidateRel: string): boolean {
  const folder = normalizeRelative(folderRel);
  const candidate = normalizeRelative(candidateRel);
  return candidate === folder || candidate.startsWith(`${folder}/`);
}

async function relativePathTaken(relativePath: string): Promise<boolean> {
  return pathExists(resolveSafePath(relativePath));
}

export async function readFile(relativePath: string): Promise<{
  path: string;
  name: string;
  content: string;
  mtimeMs: number;
  size: number;
  hash: string;
}> {
  const normalized = requireDiagram(relativePath);
  const abs = resolveSafePath(normalized);
  const disk = await readDisk(abs);
  if (!disk.exists) throw httpFail(404, "Not found", "not_found");
  return {
    path: toRelativePath(abs),
    name: path.basename(abs),
    content: disk.content,
    mtimeMs: disk.mtimeMs,
    size: disk.size,
    hash: disk.hash,
  };
}

/**
 * Read a workspace `.network.json` for design export.
 * The path has to stay inside the data directory. Diagram routes still reject this extension.
 */
export async function readNetworkJson(relativePath: string): Promise<string> {
  const normalized = trimSlashes(relativePath.replace(/\\/g, "/"));
  if (!normalized.toLowerCase().endsWith(".network.json") || !isSafeDataPath(normalized)) {
    throw httpFail(400, "Only a .network.json file inside the workspace can be read here.", "invalid");
  }
  const abs = resolveSafePath(normalized);
  let stat: Awaited<ReturnType<typeof fs.lstat>>;
  try {
    stat = await fs.lstat(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(400, `Could not read ${normalized}.`, "invalid");
    rethrowKnownReadError(normalized, err);
    throw err;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw httpFail(400, "Not a network JSON file.", "invalid");
  }
  try {
    return await fs.readFile(abs, "utf8");
  } catch (err) {
    rethrowKnownReadError(normalized, err);
    throw err;
  }
}

/** Diagram text, or the sibling network JSON a design export is allowed to read. */
export async function readExportInput(relativePath: string): Promise<string> {
  if (relativePath.toLowerCase().endsWith(".network.json")) return readNetworkJson(relativePath);
  return (await readFile(relativePath)).content;
}

export async function networkBesideDiagram(diagramPath: string): Promise<{ hasNetwork: boolean; path: string | null }> {
  let content: string;
  try {
    content = (await readFile(diagramPath)).content;
  } catch {
    return { hasNetwork: false, path: null };
  }
  const sibling = siblingNetworkPath(diagramPath, content);
  if (!sibling.path.toLowerCase().endsWith(".network.json") || !isSafeDataPath(sibling.path)) {
    return { hasNetwork: false, path: null };
  }
  try {
    const abs = resolveSafePath(sibling.path);
    const stat = await fs.lstat(abs);
    if (stat.isSymbolicLink() || !stat.isFile()) return { hasNetwork: false, path: sibling.path };
    return { hasNetwork: true, path: sibling.path };
  } catch {
    return { hasNetwork: false, path: sibling.path };
  }
}

export async function writeFile(
  relativePath: string,
  content: string,
  options: WriteOptions = {},
): Promise<{
  path: string;
  mtimeMs: number;
  size: number;
  hash: string;
  unchanged?: boolean;
  revisionId?: string;
}> {
  assertDataWritable();
  const normalized = requireDiagram(relativePath);
  const abs = resolveSafePath(normalized);
  const relative = toRelativePath(abs);
  await assertWriteAllowed(relative, options.lockToken);

  const disk = await readDisk(abs);
  const decision = evaluateWrite(disk, { ...options, content });

  if (decision.action === "reject") {
    if (decision.code === "missing") {
      throw httpFail(409, "This diagram is no longer on disk.", "missing");
    }
    if (decision.code === "exists") {
      throw httpFail(
        409,
        "A diagram already exists at that path. Choose a different name.",
        "exists",
        { path: relative },
      );
    }
    if (!disk.exists) throw httpFail(409, "This diagram changed on disk.", "conflict");
    throw httpFail(409, "This diagram changed on disk since it was last loaded.", "conflict", {
      current: {
        path: relative,
        content: disk.content,
        mtimeMs: disk.mtimeMs,
        size: disk.size,
        hash: disk.hash,
      },
    });
  }

  if (decision.action === "unchanged" && disk.exists) {
    await noteDiagramSighting({ path: relative, hash: disk.hash });
    return {
      path: relative,
      mtimeMs: disk.mtimeMs,
      size: disk.size,
      hash: disk.hash,
      unchanged: true,
    };
  }

  let revisionId: string | undefined;
  if (decision.action === "overwrite" && disk.exists) {
    revisionId = await snapshotPrevious(relative, disk);
  }

  await fs.mkdir(path.dirname(abs), { recursive: true });
  await atomicWriteText(abs, content);
  await dropThumbnail(relative);
  const stat = await fs.stat(abs);
  const search = await import("./search.js");
  await search.rememberSearchEntry(relative, content, stat.mtimeMs, stat.size);
  await noteDiagramSighting({ path: relative, hash: hashContent(content) });
  noteSync({ kind: "content", summary: `Update ${relative}` });
  invalidateDiagramLint([relative]);
  const topology = await import("./topology.js");
  await topology.rebuildTopologyIfPresent(relative, content);
  return {
    path: relative,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    hash: hashContent(content),
    revisionId,
  };
}

export async function restoreRevision(
  relativePath: string,
  id: string,
  lockToken?: string | null,
): Promise<{
  path: string;
  mtimeMs: number;
  size: number;
  hash: string;
  content: string;
  unchanged?: boolean;
  revisionId?: string;
}> {
  const revision = await readRevision(relativePath, id);
  const written = await writeFile(relativePath, revision.content, { force: true, lockToken });
  return { ...written, content: revision.content };
}

export async function createFolder(relativePath: string): Promise<{ path: string }> {
  assertDataWritable();
  const cleaned = normalizeRelative(relativePath);
  if (!cleaned) throw httpFail(400, "Folder path required", "invalid");
  const abs = resolveSafePath(cleaned);
  let existing: Awaited<ReturnType<typeof fs.stat>> | null = null;
  try {
    existing = await fs.stat(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw err;
  }
  if (existing?.isDirectory()) {
    throw httpFail(409, "That folder already exists.", "exists", { path: toRelativePath(abs) });
  }
  if (existing) {
    throw httpFail(409, "Something already exists at that path.", "exists", { path: toRelativePath(abs) });
  }
  await fs.mkdir(abs, { recursive: true });
  const created = toRelativePath(abs);
  noteSync({ kind: "structural", summary: `Create folder ${created}` });
  return { path: created };
}

export type RenameOptions = {
  /** When other files link here, rewrite those click targets. Without this, the rename is refused. */
  updateLinks?: boolean;
  /**
   * Lock token of the editor renaming this item. A live lock with this token
   * is the same editor, not another window. Omitted by the dashboard.
   */
  lockToken?: string | null;
  /**
   * Session id of the editor renaming this item. It counts only for a lock
   * held by this server process. Omitted by the dashboard.
   */
  sessionId?: string | null;
};

async function readDiagramSources(): Promise<{ path: string; content: string }[]> {
  const unreadable: UnreadableDiagram[] = [];
  const files = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  return files.map((file) => ({ path: file.path, content: file.content }));
}

export async function diagramLinks(relativePath: string): Promise<DiagramLinkEnds & { path: string }> {
  const file = await readFile(relativePath);
  const ends = linksFor(indexDiagramLinks(await readDiagramSources()), file.path);
  return { path: file.path, ...ends };
}

function lintPathsAfterRename(
  sources: readonly { path: string }[],
  fromRel: string,
  toRel: string,
  isDir: boolean,
): string[] {
  if (!isDir) return [fromRel, toRel];
  const prefix = `${fromRel}/`;
  const paths: string[] = [];
  for (const file of sources) {
    if (file.path !== fromRel && !file.path.startsWith(prefix)) continue;
    paths.push(file.path);
    paths.push(`${toRel}${file.path.slice(fromRel.length)}`);
  }
  return paths.length > 0 ? paths : [fromRel, toRel];
}

function lintPathsAfterDelete(sources: readonly { path: string }[], rel: string, isDir: boolean): string[] {
  if (!isDir) return [rel];
  const prefix = `${rel}/`;
  const paths = sources.filter((file) => file.path === rel || file.path.startsWith(prefix)).map((file) => file.path);
  return paths.length > 0 ? paths : [rel];
}

export async function renameItem(
  fromPath: string,
  toPath: string,
  options: RenameOptions = {},
): Promise<{ path: string; updated: string[]; skippedLocked: string[]; dataFiles: DataFileMove[] }> {
  const fromAbs = resolveSafePath(fromPath);
  const toAbs = resolveSafePath(toPath);
  if (path.resolve(fromAbs) === path.resolve(toAbs)) {
    return { path: toRelativePath(fromAbs), updated: [], skippedLocked: [], dataFiles: [] };
  }

  let fromStat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    fromStat = await fs.stat(fromAbs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Not found", "not_found");
    throw err;
  }

  if (fromStat.isFile()) {
    const extensionError = libraryFileExtensionError(fromPath, toPath);
    if (extensionError) throw httpFail(400, extensionError, "invalid");
  }

  const fromRel = toRelativePath(fromAbs);
  const toRel = toRelativePath(toAbs);
  if (fromStat.isDirectory() && isInsideFolder(fromRel, toRel)) {
    throw httpFail(
      400,
      "A folder cannot be moved into itself or one of its subfolders.",
      "descendant",
    );
  }
  if (await pathExists(toAbs)) {
    const suggestedPath = await resolveAvailablePath(toRel, relativePathTaken, { word: "copy" });
    throw httpFail(409, "Something already exists at that path.", "collision", {
      path: toRel,
      suggestedPath,
    });
  }

  const sources = await readDiagramSources();
  // Click links and linked plans, cable maps, circuit inventories, and rack elevations share one confirmation and one write per diagram.
  const rewrites = withLinkedDocumentRewrites(
    sources,
    planLinkRewrites(sources, fromRel, toRel, fromStat.isDirectory()),
    fromRel,
    toRel,
    fromStat.isDirectory(),
  );
  // IP and VLAN plans that link a rack elevation being renamed share the same confirmation.
  const rackLinks = await import("./ipplans/rackLinks.js");
  const planRewrites = await rackLinks.planRackRewrites(fromRel, toRel, fromStat.isDirectory());
  // Cable maps that link a rack elevation being renamed share it too.
  const cableRackLinks = await import("./cableMap/rackLinks.js");
  const mapRewrites = await cableRackLinks.cableMapRackRewrites(fromRel, toRel, fromStat.isDirectory());
  // Runbooks with a step that targets a renamed document share it as well.
  const runbookTargets = await import("./runbooks/targetLinks.js");
  const runbookRewrites = await runbookTargets.runbookTargetRewrites(fromRel, toRel, fromStat.isDirectory());
  // So do site packages that link it.
  const siteLinks = await import("./sites/links.js");
  const siteRewrites = await siteLinks.siteLinkRewrites(fromRel, toRel, fromStat.isDirectory());
  if (rewrites.length + planRewrites.length + mapRewrites.length + runbookRewrites.length + siteRewrites.length > 0 && !options.updateLinks) {
    throw httpFail(409, "Other diagrams link here. Confirm to update those links.", "links", {
      files: [
        ...rewrites.map((item) => item.path),
        ...planRewrites.map((item) => item.path),
        ...mapRewrites.map((item) => item.path),
        ...runbookRewrites.map((item) => item.path),
        ...siteRewrites.map((item) => item.path),
      ],
    });
  }
  const skippedLocked: string[] = [];
  const liveRewrites = [];
  for (const rewrite of rewrites) {
    const inside =
      rewrite.path === fromRel || (fromStat.isDirectory() && rewrite.path.startsWith(`${fromRel}/`));
    if (!inside && (await isPathLocked(rewrite.path, false))) {
      skippedLocked.push(rewrite.path);
      continue;
    }
    liveRewrites.push(rewrite);
  }
  const livePlanRewrites = [];
  for (const rewrite of planRewrites) {
    const inside =
      rewrite.path === fromRel || (fromStat.isDirectory() && rewrite.path.startsWith(`${fromRel}/`));
    if (!inside && (await isPathLocked(rewrite.path, false))) {
      skippedLocked.push(rewrite.path);
      continue;
    }
    livePlanRewrites.push(rewrite);
  }
  const liveMapRewrites = [];
  for (const rewrite of mapRewrites) {
    const inside =
      rewrite.path === fromRel || (fromStat.isDirectory() && rewrite.path.startsWith(`${fromRel}/`));
    if (!inside && (await isPathLocked(rewrite.path, false))) {
      skippedLocked.push(rewrite.path);
      continue;
    }
    liveMapRewrites.push(rewrite);
  }
  const liveRunbookRewrites = [];
  for (const rewrite of runbookRewrites) {
    const inside =
      rewrite.path === fromRel || (fromStat.isDirectory() && rewrite.path.startsWith(`${fromRel}/`));
    if (!inside && (await isPathLocked(rewrite.path, false))) {
      skippedLocked.push(rewrite.path);
      continue;
    }
    liveRunbookRewrites.push(rewrite);
  }
  const liveSiteRewrites = [];
  for (const rewrite of siteRewrites) {
    const inside =
      rewrite.path === fromRel || (fromStat.isDirectory() && rewrite.path.startsWith(`${fromRel}/`));
    if (!inside && (await isPathLocked(rewrite.path, false))) {
      skippedLocked.push(rewrite.path);
      continue;
    }
    liveSiteRewrites.push(rewrite);
  }

  const holder =
    options.lockToken || options.sessionId
      ? { token: options.lockToken, sessionId: options.sessionId }
      : undefined;
  await assertUnlocked(fromRel, fromStat.isDirectory(), holder);
  await fs.mkdir(path.dirname(toAbs), { recursive: true });
  await fs.rename(fromAbs, toAbs);
  await moveDiagramSighting(fromRel, toRel, fromStat.isDirectory());
  await rewriteFavoritePaths(fromRel, toRel, fromStat.isDirectory());
  await relocateHistory(fromRel, toRel, fromStat.isDirectory());
  await relocateLocks(fromRel, toRel, fromStat.isDirectory());
  await relocateThumbnails(fromRel, toRel, fromStat.isDirectory());
  const search = await import("./search.js");
  await search.moveSearchEntries(fromRel, toRel, fromStat.isDirectory());
  const companions = await relocateCompanions(sources, fromRel, toRel, fromStat.isDirectory());
  const pending = new Map<string, string>();
  for (const rewrite of liveRewrites) pending.set(rewrite.nextPath, rewrite.content);
  for (const update of companions.updates) {
    if (skippedLocked.includes(update.path)) continue;
    const base = pending.get(update.path) ?? update.original;
    pending.set(update.path, update.apply(base));
  }
  noteSync({ kind: "structural", summary: `Rename ${fromRel} to ${toRel}` });
  invalidateDiagramLint(lintPathsAfterRename(sources, fromRel, toRel, fromStat.isDirectory()));
  const updated: string[] = [];
  for (const rewrite of liveRewrites) {
    const content = pending.get(rewrite.nextPath) ?? rewrite.content;
    await writeFile(rewrite.nextPath, content, { force: true });
    updated.push(rewrite.nextPath);
    pending.delete(rewrite.nextPath);
  }
  for (const [dest, content] of pending) {
    await writeFile(dest, content, { force: true });
  }
  updated.push(...(await rackLinks.applyPlanRackRewrites(livePlanRewrites)));
  updated.push(...(await cableRackLinks.applyCableMapRackRewrites(liveMapRewrites)));
  updated.push(...(await runbookTargets.applyRunbookTargetRewrites(liveRunbookRewrites)));
  updated.push(...(await siteLinks.applySiteLinkRewrites(liveSiteRewrites)));
  return { path: toRel, updated, skippedLocked, dataFiles: companions.dataFiles };
}

/**
 * Change how a name is written where both spellings are the same file, as with
 * capitals on macOS and Windows. `renameItem` refuses that, because it sees the
 * item itself at the new path. Links in other files are left as they are.
 */
export async function respellItem(fromPath: string, toPath: string): Promise<void> {
  assertDataWritable();
  const fromAbs = resolveSafePath(fromPath);
  const isDir = (await fs.stat(fromAbs)).isDirectory();
  try {
    await fs.rename(fromAbs, resolveSafePath(toPath));
  } catch {
    throw httpFail(409, `${fromPath} could not be renamed to ${toPath}. Close any program that uses it, then pull again.`, "rename_failed");
  }
  await moveDiagramSighting(fromPath, toPath, isDir);
  await rewriteFavoritePaths(fromPath, toPath, isDir);
  await relocateHistory(fromPath, toPath, isDir);
  await relocateLocks(fromPath, toPath, isDir);
  await relocateThumbnails(fromPath, toPath, isDir);
  const search = await import("./search.js");
  await search.moveSearchEntries(fromPath, toPath, isDir);
}

export async function moveItem(
  fromPath: string,
  toFolder: string,
  options: RenameOptions = {},
): Promise<{ path: string; updated: string[]; skippedLocked: string[]; dataFiles: DataFileMove[] }> {
  const from = normalizeRelative(fromPath);
  const name = path.posix.basename(from);
  const folder = normalizeRelative(toFolder);
  const dest = folder ? `${folder}/${name}` : name;
  if (dest === from) {
    throw httpFail(409, "That item is already in this folder.", "same");
  }
  return renameItem(fromPath, dest, options);
}

/**
 * Copy a diagram or folder to a new collision-safe path in the same place.
 *
 * The copy starts unfavorited and with no revision history. A later save
 * builds history for the copy only. The source lock is left where it is, and
 * the copy does not inherit it.
 */
export type DuplicateOptions = {
  /**
   * When the diagram has a sibling data file, true copies that file and points
   * the duplicate at the copy. False leaves both diagrams on the original file.
   * Omitted while a sibling data file exists is refused so the caller chooses.
   */
  copyData?: boolean;
  /**
   * Workspace path for the copy. Omitted keeps the collision-safe
   * `Name (copy)` name beside the original. A path that already exists is a
   * conflict, and nothing is written.
   */
  to?: string;
};

async function duplicateDestination(fromRel: string, isDirectory: boolean, requested: string | undefined): Promise<string> {
  const trimmed = requested?.trim() ?? "";
  if (!trimmed) return resolveAvailablePath(fromRel, relativePathTaken, { word: "copy" });
  const destAbs = resolveSafePath(trimmed);
  const destRel = toRelativePath(destAbs);
  if (!destRel) throw httpFail(400, "to is required", "invalid");
  if (isDirectory) {
    if (isDiagramFile(destRel)) throw httpFail(400, "A folder copy cannot use a .mmd path.", "invalid");
    if (isInsideFolder(fromRel, destRel)) {
      throw httpFail(400, "A folder cannot be copied into itself or one of its subfolders.", "descendant");
    }
  } else {
    const extensionError = libraryFileExtensionError(fromRel, destRel);
    if (extensionError) throw httpFail(400, extensionError, "invalid");
  }
  if (await pathExists(destAbs)) {
    const suggestedPath = await resolveAvailablePath(destRel, relativePathTaken, { word: "copy" });
    throw httpFail(409, "Something already exists at that path.", "collision", {
      path: destRel,
      suggestedPath,
    });
  }
  return destRel;
}

/** A runbook without what a run recorded, or null when there is nothing to leave out and the bytes can be copied. */
function runbookToPlanAgain(content: string): string | null {
  try {
    const document = normalizeRunbook(JSON.parse(content));
    return document && hasRunRecord(document) ? `${JSON.stringify(clearRunRecord(document))}\n` : null;
  } catch {
    return null;
  }
}

export async function duplicateItem(
  relativePath: string,
  options: DuplicateOptions = {},
): Promise<{ path: string; type: "file" | "folder"; dataFiles: DataFileMove[] }> {
  const normalized = normalizeRelative(relativePath);
  if (!normalized) throw httpFail(400, "path is required", "invalid");
  const abs = resolveSafePath(normalized);

  let stat: Awaited<ReturnType<typeof fs.lstat>>;
  try {
    stat = await fs.lstat(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Not found", "not_found");
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw httpFail(400, "Only diagrams and folders can be duplicated", "invalid");
  }

  const fromRel = toRelativePath(abs);
  const sources = await readDiagramSources();
  const companions = await existingCompanions(sources, fromRel, stat.isDirectory());
  if (companions.length > 0 && options.copyData == null) {
    throw httpFail(
      409,
      "This diagram has a data file beside it. Set copyData true to copy that file, or false to share it.",
      "data",
      { files: companions },
    );
  }
  const destRel = await duplicateDestination(fromRel, stat.isDirectory(), options.to);
  const destAbs = resolveSafePath(destRel);
  await fs.mkdir(path.dirname(destAbs), { recursive: true });

  if (stat.isDirectory()) {
    await fs.mkdir(destAbs);
    try {
      await copyFolderContents(abs, destAbs, new Set(companions));
      const dataFiles =
        options.copyData === true ? await copyFolderCompanions(fromRel, destRel, companions) : [];
      if (options.copyData === true) {
        await rewriteCopiedFolderSources(destRel, fromRel);
      }
      const copied = toRelativePath(destAbs);
      noteSync({ kind: "structural", summary: `Duplicate ${fromRel} to ${copied}` });
      return { path: copied, type: "folder", dataFiles };
    } catch (err) {
      await fs.rm(destAbs, { recursive: true, force: true });
      throw err;
    }
  }

  // A cable map, a circuit inventory, a change runbook, a rack elevation, an IP and VLAN plan, or a site package is its own document: copy the bytes, with no companion data.
  const ownDocument =
    isCableMapPath(fromRel) || isCircuitInventoryPath(fromRel) || isRunbookPath(fromRel) || isRacksPath(fromRel) || isIpPlanPath(fromRel) || isSitePath(fromRel);
  if (!stat.isFile() || (!isDiagramFile(fromRel) && !ownDocument)) {
    throw httpFail(400, "Only .mmd diagram files are supported", "invalid");
  }
  if (ownDocument) {
    const planned = isRunbookPath(fromRel) ? runbookToPlanAgain(await fs.readFile(abs, "utf8")) : null;
    if (planned === null) await fs.copyFile(abs, destAbs);
    else await atomicWriteText(destAbs, planned);
    const copied = toRelativePath(destAbs);
    noteSync({ kind: "structural", summary: `Duplicate ${fromRel} to ${copied}` });
    return { path: copied, type: "file", dataFiles: [] };
  }
  const content = await fs.readFile(abs, "utf8");
  if (options.copyData === true) {
    const copied = await copyCompanionsBeside(fromRel, destRel, content, companions);
    const written = await writeFile(destRel, copied.content);
    noteSync({ kind: "structural", summary: `Duplicate ${fromRel} to ${written.path}` });
    return { path: written.path, type: "file", dataFiles: copied.dataFiles };
  }
  const written = await writeFile(destRel, replaceTopologyPath(content, null));
  noteSync({ kind: "structural", summary: `Duplicate ${fromRel} to ${written.path}` });
  return { path: written.path, type: "file", dataFiles: [] };
}

async function rewriteCopiedFolderSources(destDir: string, fromDir: string): Promise<void> {
  const tree = flattenFiles(await buildTree(destDir));
  for (const file of tree) {
    const current = await readFile(file.path);
    const next = rewriteSourcePrefix(current.content, fromDir, destDir);
    if (next !== current.content) await writeFile(file.path, next, { force: true, expectedHash: current.hash });
  }
}

function staysInDataRoot(absPath: string): boolean {
  const root = path.resolve(ensureDataRoot());
  const relative = path.relative(root, path.resolve(absPath));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Copy a folder's regular files and subfolders. Diagrams go through the
 * normal write path. Other files are copied as bytes, so images and notes
 * keep their names. Companion data files are left for the copy-or-share
 * step. Hidden names (`.meta`, `.git`, and the rest) and symlinks are not
 * followed. A file or folder that cannot be read is skipped.
 */
async function copyFolderContents(
  srcAbs: string,
  destAbs: string,
  companions: ReadonlySet<string>,
): Promise<void> {
  if (!staysInDataRoot(srcAbs) || !staysInDataRoot(destAbs)) return;
  let entries;
  try {
    entries = await fs.readdir(srcAbs, { withFileTypes: true });
  } catch (err) {
    if (skippedUnreadable(toRelativePath(srcAbs), err)) return;
    throw err;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === META_DIR_NAME) continue;
    if (entry.isSymbolicLink()) continue;
    const src = path.join(srcAbs, entry.name);
    const dest = path.join(destAbs, entry.name);
    if (!staysInDataRoot(src) || !staysInDataRoot(dest)) continue;
    let srcStat: Awaited<ReturnType<typeof fs.lstat>>;
    try {
      srcStat = await fs.lstat(src);
    } catch (err) {
      if (skippedUnreadable(toRelativePath(src), err)) continue;
      throw err;
    }
    if (srcStat.isSymbolicLink()) continue;
    if (companions.has(toRelativePath(src))) continue;
    if (srcStat.isDirectory()) {
      try {
        await fs.mkdir(dest);
      } catch (err) {
        if (skippedUnreadable(toRelativePath(dest), err)) continue;
        throw err;
      }
      await copyFolderContents(src, dest, companions);
      continue;
    }
    if (!srcStat.isFile()) continue;
    const destRel = toRelativePath(dest);
    try {
      if (isDiagramFile(entry.name)) {
        const content = await fs.readFile(src, "utf8");
        await writeFile(destRel, content);
      } else {
        await fs.copyFile(src, dest);
      }
    } catch (err) {
      if (skippedUnreadable(destRel, err)) continue;
      throw err;
    }
  }
}

export type DeleteOptions = {
  confirmLinks?: boolean;
  /**
   * When a sibling data file exists, true moves it to the trash with the diagram.
   * False leaves the file in the workspace. Omitted while a sibling exists is
   * refused so the caller chooses. A file another diagram still uses is kept
   * even when this is true.
   */
  deleteData?: boolean;
};

export type DeleteResult = {
  path: string;
  trashed: true;
  dataKept: KeptDataFile[];
  message: string;
};

export async function deleteItem(relativePath: string, options: DeleteOptions = {}): Promise<DeleteResult> {
  const abs = resolveSafePath(relativePath);
  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Not found", "not_found");
    throw err;
  }
  const rel = toRelativePath(abs);
  const sources = await readDiagramSources();
  if (!options.confirmLinks) {
    const inbound = inboundLinkFiles(indexDiagramLinks(sources), rel, stat.isDirectory());
    const sites = await (await import("./sites/links.js")).sitesLinking(rel, stat.isDirectory());
    if (inbound.length + sites.length > 0) {
      throw httpFail(
        409,
        inbound.length === 0
          ? "Site packages use this. They will show it as missing after it is moved to the trash."
          : sites.length === 0
            ? "Other diagrams link here. They will show a broken link after this is moved to the trash."
            : "Other diagrams and site packages link here. They will show a broken link after this is moved to the trash.",
        "linked",
        { files: [...inbound, ...sites.map((site) => site.path)] },
      );
    }
  }
  const companions = await existingCompanions(sources, rel, stat.isDirectory());
  if (companions.length > 0 && options.deleteData == null) {
    throw httpFail(
      409,
      "A data file sits next to this diagram. Set deleteData true to trash that file, or false to keep it.",
      "data",
      { files: companions },
    );
  }
  const kept: KeptDataFile[] = [];
  const exclusive: string[] = [];
  if (options.deleteData === true) {
    for (const dataPath of companions) {
      const diagrams = diagramsUsingDataFile(sources, dataPath, rel, stat.isDirectory());
      if (diagrams.length > 0) kept.push({ file: dataPath, diagrams });
      else exclusive.push(dataPath);
    }
  }
  if (options.deleteData === false && stat.isDirectory() && companions.length > 0) {
    const parked = await parkDataFiles(rel, companions);
    try {
      await moveToTrash(relativePath);
    } catch (err) {
      await unparkDataFiles(parked);
      throw err;
    }
    await unparkDataFiles(parked);
  } else if (options.deleteData === true && stat.isDirectory() && kept.length > 0) {
    const parked = await parkDataFiles(rel, kept.map((item) => item.file));
    try {
      await moveToTrash(relativePath);
    } catch (err) {
      await unparkDataFiles(parked);
      throw err;
    }
    await unparkDataFiles(parked);
  } else if (options.deleteData === true && !stat.isDirectory()) {
    await moveToTrash(relativePath, { dataFiles: exclusive });
  } else {
    await moveToTrash(relativePath);
  }
  await forgetDiagramSighting(rel, stat.isDirectory());
  noteSync({ kind: "structural", summary: `Delete ${normalizeRelative(relativePath)}` });
  invalidateDiagramLint(lintPathsAfterDelete(sources, rel, stat.isDirectory()));
  return { path: rel, trashed: true, dataKept: kept, message: dataKeptMessage(kept) };
}

export async function readDiagramSourcesWithHash(unreadable?: UnreadableDiagram[]): Promise<{ path: string; content: string; hash: string }[]> {
  const files = flattenFiles(await buildTree());
  const sources: { path: string; content: string; hash: string }[] = [];
  for (const file of files) {
    try {
      const content = await readFile(file.path);
      sources.push({ path: content.path, content: content.content, hash: content.hash });
    } catch (err) {
      const skipped = unreadable ? skippedUnreadable(file.path, err) : null;
      if (!skipped) throw err;
      unreadable?.push(skipped);
    }
  }
  return sources;
}

/** Remember the diagrams on disk. A sync pull calls this before and after it applies the remote tree. */
export async function captureDiagramSightings(): Promise<void> {
  const { backgroundWritersPaused } = await import("./instanceLock.js");
  if (backgroundWritersPaused()) return;
  const unreadable: UnreadableDiagram[] = [];
  const files = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  await observeDiagramSightings(
    files.map((file) => ({ path: file.path, hash: file.hash })),
    unreadable.map((item) => item.path),
  );
}

export type RepairOptions = {
  /** Defaults to true. A preview writes nothing. */
  dryRun?: boolean;
  /** Writes only when this is true and dryRun is false. */
  confirm?: boolean;
  lockToken?: string | null;
  /**
   * Pairs the user confirmed. Omit to apply every unambiguous suggestion.
   * A pair that is not in the current preview is rejected.
   */
  choices?: { from: string; to: string }[] | null;
};

export function repairOptionsFromBody(body: Record<string, unknown>): RepairOptions {
  if (body.dryRun != null && typeof body.dryRun !== "boolean") {
    throw httpFail(400, "dryRun must be a boolean", "invalid");
  }
  if (body.confirm != null && typeof body.confirm !== "boolean") {
    throw httpFail(400, "confirm must be a boolean", "invalid");
  }
  if (body.lockToken != null && typeof body.lockToken !== "string") {
    throw httpFail(400, "lockToken must be a string", "invalid");
  }
  let choices: RepairOptions["choices"] = null;
  if (body.choices != null) {
    if (!Array.isArray(body.choices)) throw httpFail(400, "choices must be a list", "invalid");
    if (body.choices.length > 500) throw httpFail(400, "choices is too long", "invalid");
    choices = body.choices.map((item) => {
      if (!item || typeof item !== "object") throw httpFail(400, "choices must be a list of from and to", "invalid");
      const record = item as { from?: unknown; to?: unknown };
      if (typeof record.from !== "string" || typeof record.to !== "string" || !record.from.trim() || !record.to.trim()) {
        throw httpFail(400, "choices must be a list of from and to", "invalid");
      }
      if (record.from.length > 500 || record.to.length > 500) {
        throw httpFail(400, "choice path is too long", "invalid");
      }
      return { from: record.from, to: record.to };
    });
  }
  return {
    dryRun: body.dryRun !== false,
    confirm: body.confirm === true,
    lockToken: typeof body.lockToken === "string" ? body.lockToken : null,
    choices,
  };
}

function brokenDiagramTargets(files: readonly { path: string; content: string }[]): Set<string> {
  const broken = new Set<string>();
  for (const link of indexDiagramLinks(files)) {
    if (link.broken && link.resolved) broken.add(link.resolved);
  }
  return broken;
}

function toSuggestions(pending: readonly PendingRename[]): LinkRepairSuggestion[] {
  return pending
    .map((item) => ({
      from: item.from,
      to: item.to,
      match: item.match,
      candidates: [...item.candidates],
    }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

function selectRepairs(
  choices: { from: string; to: string }[] | null | undefined,
  applicable: readonly { from: string; to: string }[],
): { from: string; to: string }[] {
  const allowed = new Map(applicable.map((item) => [item.from, item.to]));
  if (choices == null) return applicable.map((item) => ({ from: item.from, to: item.to }));
  for (const choice of choices) {
    const from = normalizeRelative(choice.from);
    const to = normalizeRelative(choice.to);
    if (allowed.get(from) !== to) {
      throw httpFail(409, "Preview the repair again. That match is no longer available.", "stale");
    }
  }
  return choices.map((choice) => ({
    from: normalizeRelative(choice.from),
    to: normalizeRelative(choice.to),
  }));
}

/**
 * Preview or apply click repairs for a rename that happened outside the app.
 * Nothing is written unless `confirm` is true and `dryRun` is false. Ambiguous
 * matches are returned and never chosen. Applied edits go through `writeFile`,
 * so they keep revision history.
 */
export async function repairDiagramLinks(options: RepairOptions = {}): Promise<LinkRepairPlan> {
  const dryRun = options.dryRun !== false;
  const confirm = options.confirm === true;
  const unreadable: UnreadableDiagram[] = [];
  const files = await readDiagramSourcesWithHash(unreadable);
  let pending = await observeDiagramSightings(
    files.map((file) => ({ path: file.path, hash: file.hash })),
    unreadable.map((item) => item.path),
  );
  const broken = brokenDiagramTargets(files);
  pending = pending.filter((item) => broken.has(item.from));
  await setPendingRepairs(pending);

  const suggestions = toSuggestions(pending);
  const applicable = suggestions.filter(
    (item): item is LinkRepairSuggestion & { to: string } => item.to != null && item.match !== "ambiguous",
  );
  const applicableMoves = applicable.map((item) => ({ from: item.from, to: item.to }));
  const preview = planRepairRewrites(files, applicableMoves);
  const previewChanges = preview.map((item) => ({ path: item.path, links: item.links }));
  const dataFiles = await externalDataRepairs(files, applicableMoves);
  if (dryRun || !confirm) {
    return { suggestions, changes: previewChanges, dataFiles, applied: false, saved: [], unreadable };
  }

  const selected = selectRepairs(options.choices, applicable);
  const rewrites = planRepairRewrites(files, selected);
  const selectedFrom = new Set(selected.map((item) => item.from));
  const selectedData = dataFiles.filter((item) =>
    selected.some((choice) => choice.to === item.diagram && selectedFrom.has(choice.from)),
  );
  const pendingWrites = new Map<string, string>();
  for (const rewrite of rewrites) pendingWrites.set(rewrite.path, rewrite.content);
  const dataByDiagram = new Map<string, { from: string; to: string }[]>();
  for (const repair of selectedData) {
    const list = dataByDiagram.get(repair.diagram) ?? [];
    list.push({ from: repair.from, to: repair.to });
    dataByDiagram.set(repair.diagram, list);
  }
  for (const [diagram, repairs] of dataByDiagram) {
    const base = pendingWrites.get(diagram) ?? files.find((file) => file.path === diagram)?.content;
    if (base == null) continue;
    pendingWrites.set(diagram, applyExternalDataRepairs(base, repairs));
  }
  const saved: string[] = [];
  for (const [diagramPath, content] of pendingWrites) {
    const disk = files.find((file) => file.path === diagramPath);
    if (!disk || disk.content === content) continue;
    await writeFile(diagramPath, content, {
      expectedHash: disk.hash,
      lockToken: options.lockToken ?? null,
    });
    saved.push(diagramPath);
  }
  saved.sort((a, b) => a.localeCompare(b));
  const appliedFrom = new Set(selected.map((item) => item.from));
  await setPendingRepairs(pending.filter((item) => !appliedFrom.has(item.from)));
  return {
    suggestions: suggestions.filter((item) => !appliedFrom.has(item.from)),
    changes: rewrites.map((item) => ({ path: item.path, links: item.links })),
    dataFiles: selectedData,
    applied: true,
    saved,
    unreadable,
  };
}
