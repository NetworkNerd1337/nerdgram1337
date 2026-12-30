import { createGeneratedDiagram, importInputFromBody, refreshGeneratedDiagram, upsertGeneratedDiagram } from "../diagramDataFiles.js";
import { lintWorkspaceCached } from "../diagramLintCache.js";
import { lintDocument, lintDocuments } from "../documentHealth.js";
import { toolKindOfPath } from "../toolKinds.js";
import * as historyApi from "../historyApi.js";
import { lintDiagramSource, unsavableDiagramMessage } from "../mermaidSyntax.js";
import { readLinkedDoc } from "../linkedDocLoader.js";
import * as store from "../fsStore.js";
import { resolveSafePath } from "../paths.js";
import { createRateLimiter } from "../renderDiagram.js";
import { applyReplace, previewReplace } from "../replace.js";
import * as search from "../search.js";
import { readListPageValues, slicePage, type ListPage } from "../pageQuery.js";
import { httpFail } from "../storage.js";
import fs from "node:fs/promises";
import type { GenerateArgs, McpBackend, RefreshArgs, RenderArgs } from "./backend.js";
import * as toolDocuments from "../toolDocuments.js";
import {
  inspectDiagramElement,
  linkDiagramDocument,
  parseTagChanges,
  readDiagramTags,
  unlinkDiagramDocument,
  updateDiagramTags,
} from "../diagramTagsStore.js";
import { parseRetagChanges, readIpPlanUsage, retagIpPlanDiagrams } from "../ipplans/usage.js";
import { readFreePorts, readRackSpace } from "../rackFinders.js";
import { parseDeviceRenames, readDeviceUsage, readPortUsage, renameDevices } from "../deviceUsageStore.js";
import { parseLinkedIdChanges, readLinkedIdUsage, retagLinkedIdDiagrams } from "../linkedIdUsageStore.js";
import { checkCableMapNeighbors } from "../cableMap/neighborCheckStore.js";
import { linkSiteDocuments } from "../sites/crossLinksStore.js";
import { exportSiteArchive } from "../sites/exportArchive.js";
import { readSiteOverview } from "../sites/overview.js";
import { checkConfigText, readIpPlanConfig, readNextFree } from "../ipplans/planTools.js";
import { renderWithLabels, sourceWithBakedLabels } from "../diagramLabelSource.js";
import { createImpactRunbook, readImpact } from "../impactStore.js";
import { findValueInLibrary, readFindRequest } from "../valueFindStore.js";

const MAX_EXPORT_FILES = 500;
const MAX_EXPORT_CHARS = 8_000_000;

type TreeNode = { type: string; path: string; children?: TreeNode[] };

function walkFiles(nodes: TreeNode[]): TreeNode[] {
  const files: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "folder" && node.children) files.push(...walkFiles(node.children));
    else if (node.type === "file") files.push(node);
  }
  return files;
}

async function statWorkspaceFile(filePath: string): Promise<{ size: number; mtimeMs: number } | null> {
  try {
    const stat = await fs.stat(resolveSafePath(filePath));
    if (!stat.isFile()) return null;
    return { size: stat.size, mtimeMs: stat.mtimeMs };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw err;
  }
}

function oneOfPathOrSource(input: { path?: string; source?: string }, label: string): void {
  if (input.path && input.source != null) throw httpFail(400, `Send path or source, not both.`, "invalid");
  if (!input.path && input.source == null && label === "render") {
    throw httpFail(400, "path or source is required", "invalid");
  }
}

function generateBody(input: GenerateArgs): Record<string, unknown> {
  return {
    text: input.data,
    format: input.format,
    path: input.path,
    ...(input.view != null ? { view: input.view } : {}),
    ...(input.includeDown != null ? { includeDown: input.includeDown } : {}),
    ...(input.vlan != null ? { vlan: input.vlan } : {}),
    ...(input.direction != null ? { direction: input.direction } : {}),
    ...(input.groupBy != null ? { groupBy: input.groupBy } : {}),
    ...(input.localDevice != null ? { localDevice: input.localDevice } : {}),
    ...(input.lensTags != null ? { lensTags: input.lensTags } : {}),
    ...(input.hosts != null ? { hosts: input.hosts } : {}),
    ...(input.title != null ? { title: input.title } : {}),
    ...(input.edgesText != null ? { edgesText: input.edgesText } : {}),
    ...(input.storeData != null ? { storeData: input.storeData } : {}),
  };
}

export function createLocalBackend(options: {
  tokenId: string;
  limiter: ReturnType<typeof createRateLimiter>;
}): McpBackend {
  const { tokenId, limiter } = options;

  function takeRender(): void {
    const decision = limiter.take(tokenId);
    if (!decision.ok) {
      throw httpFail(429, "Too many render requests.", "rate_limited", { retryAfterSec: decision.retryAfterSec });
    }
  }

  return {
    async list(folder, page) {
      const listing = await store.listFolder(folder);
      const parsed = optionalPage(page);
      if (!parsed) return listing;
      const paged = slicePage([...listing.folders, ...listing.files], parsed, (node) => node.path);
      return {
        path: listing.path,
        folders: paged.items.filter((node) => node.type === "folder"),
        files: paged.items.filter((node) => node.type === "file"),
        nextCursor: paged.nextCursor,
        total: paged.total,
      };
    },
    async search(input) {
      return search.searchDiagrams({
        q: input.q,
        namesOnly: input.names === true,
        contents: input.contents !== false,
        regex: input.regex === true,
        page: optionalPage(input),
      });
    },
    async find(input) {
      const { query, kinds } = readFindRequest({ q: input.q, kinds: input.kinds?.join(",") });
      return findValueInLibrary(query, kinds);
    },
    async get(filePath, options) {
      const file = await store.readFile(filePath);
      if (!options?.bakeLabels) return file;
      return { ...file, content: await sourceWithBakedLabels(file.content), labels: "baked" };
    },
    async exportFolder(folder) {
      const files = walkFiles(await store.buildTree(folder || "."));
      if (files.length > MAX_EXPORT_FILES) throw httpFail(413, "That folder has too many diagrams to export at once.", "too_large");
      const exported: { path: string; content: string }[] = [];
      let chars = 0;
      for (const file of files) {
        const content = await store.readFile(file.path);
        chars += content.content.length;
        if (chars > MAX_EXPORT_CHARS) throw httpFail(413, "That folder is too large to export at once.", "too_large");
        exported.push({ path: content.path, content: content.content });
      }
      return { path: folder, files: exported };
    },
    async lint(input) {
      oneOfPathOrSource(input, "lint");
      if (input.path && input.source == null && toolKindOfPath(input.path)) return lintDocument(input.path);
      const paths = walkFiles(await store.buildTree()).map((file) => file.path);
      if (input.source != null) {
        if (input.source.length > 512 * 1024) throw httpFail(400, "source is too large", "invalid");
        return { diagnostics: await lintDiagramSource(input.source, { diagramPaths: paths, linkedDocs: readLinkedDoc }) };
      }
      if (input.path) {
        const file = await store.readFile(input.path);
        return {
          path: file.path,
          diagnostics: await lintDiagramSource(file.content, { diagramPaths: paths, sourcePath: file.path, linkedDocs: readLinkedDoc }),
        };
      }
      const [pass, documents] = await Promise.all([
        lintWorkspaceCached({
          files: paths.map((filePath) => ({ path: filePath })),
          stat: (filePath) => statWorkspaceFile(filePath),
          read: async (filePath) => store.readFile(filePath),
        }),
        lintDocuments(),
      ]);
      return { ...pass, documents };
    },
    async render(input: RenderArgs) {
      oneOfPathOrSource(input, "render");
      takeRender();
      const raw = input.source ?? (await store.readFile(input.path || "")).content;
      const { rendered } = await renderWithLabels(raw, input);
      if (input.format === "svg") return { format: "svg", svg: rendered.body.toString("utf8") };
      return { format: "png", png: rendered.body };
    },
    async history(filePath, page) {
      const full = await historyApi.listHistory(filePath);
      const parsed = optionalPage(page);
      if (!parsed) return full;
      const paged = slicePage(full.revisions, parsed, (revision) => revision.id);
      return { ...full, revisions: paged.items, nextCursor: paged.nextCursor, total: paged.total };
    },
    diff(input) {
      return historyApi.diffHistory(input.path, input.from, input.to);
    },
    async create(input) {
      const blocked = await unsavableDiagramMessage(input.content);
      if (blocked) throw httpFail(400, blocked, "invalid");
      try {
        await store.readFile(input.path);
        throw httpFail(409, "A diagram already exists at that path.", "exists", { path: input.path });
      } catch (err) {
        const status = err && typeof err === "object" && "status" in err ? (err as { status: unknown }).status : undefined;
        if (status !== 404) throw err;
      }
      return store.writeFile(input.path, input.content);
    },
    async put(input) {
      const blocked = await unsavableDiagramMessage(input.content);
      if (blocked) throw httpFail(400, blocked, "invalid");
      return store.writeFile(input.path, input.content, {
        expectedHash: input.expectedHash ?? null,
        force: input.expectedHash == null,
      });
    },
    mkdir(folder) {
      return store.createFolder(folder);
    },
    rename(input) {
      return store.renameItem(input.from, input.to, { updateLinks: input.updateLinks !== false });
    },
    move(input) {
      return store.moveItem(input.from, input.toFolder ?? "", { updateLinks: input.updateLinks !== false });
    },
    duplicate(input) {
      return store.duplicateItem(input.path, {
        copyData: input.copyData,
        to: input.to?.trim() ? input.to : undefined,
      });
    },
    async trash(input) {
      const deleted = await store.deleteItem(input.path, {
        confirmLinks: input.confirmLinks !== false,
        deleteData: input.deleteData,
      });
      return {
        path: deleted.path,
        trashed: true,
        ...(deleted.dataKept.length > 0 ? { dataKept: deleted.dataKept, message: deleted.message } : {}),
      };
    },
    generate(input) {
      const body = generateBody(input);
      return createGeneratedDiagram({
        ...importInputFromBody(body),
        path: input.path,
        storeData: input.storeData,
      });
    },
    upsert(input) {
      const body = generateBody(input);
      return upsertGeneratedDiagram({
        ...importInputFromBody(body),
        path: input.path,
        storeData: input.storeData,
      });
    },
    async refresh(input: RefreshArgs) {
      const refreshed = await refreshGeneratedDiagram({
        path: input.path,
        text: input.data,
        edgesText: input.edgesText,
        writeData: input.data != null,
      });
      const written = await store.writeFile(refreshed.path, refreshed.mermaid, { force: true });
      return { ...refreshed, saved: true, mtimeMs: written.mtimeMs, hash: written.hash };
    },
    replacePreview(input) {
      return previewReplace(input);
    },
    replaceApply(input) {
      return applyReplace(input);
    },
    baseline(input) {
      const body = { id: input.id, name: input.name, note: input.note };
      return historyApi.createBaseline(input.path, body, input.note != null);
    },
    async diagramPaths() {
      return walkFiles(await store.buildTree()).map((file) => file.path);
    },
    async documents(input) {
      const items = await toolDocuments.listToolDocuments(input.kind, { q: input.q, folder: input.folder });
      const parsed = optionalPage(input);
      if (!parsed) return { kind: input.kind, documents: items };
      const paged = slicePage(items, parsed, (item) => String(item.path));
      return { kind: input.kind, documents: paged.items, nextCursor: paged.nextCursor, total: paged.total };
    },
    documentGet(filePath) {
      return toolDocuments.readToolDocument(filePath);
    },
    documentCreate(input) {
      return toolDocuments.createToolDocument(input);
    },
    documentPut(input) {
      return toolDocuments.putToolDocument({
        path: input.path,
        document: input.document,
        expectedHash: input.expectedHash,
        force: input.expectedHash == null,
      });
    },
    documentCheck(filePath) {
      return toolDocuments.checkToolDocument(filePath);
    },
    async documentCsv(filePath) {
      const exported = await toolDocuments.toolDocumentCsv(filePath);
      return { path: exported.path, csv: exported.csv };
    },
    documentImport(input) {
      return toolDocuments.importToolDocument(input);
    },
    async documentTemplates(kind) {
      return { kind, templates: await toolDocuments.listToolTemplates(kind) };
    },
    site(filePath) {
      return readSiteOverview(filePath);
    },
    siteLink(input) {
      return linkSiteDocuments(input);
    },
    async siteExport(input) {
      takeRender();
      const archive = await exportSiteArchive(input);
      return { format: archive.format, bytes: archive.bytes, problems: archive.problems.length };
    },
    rackElevation(input) {
      return toolDocuments.rackElevationPicture(input.path, input);
    },
    cableTrace(input) {
      return toolDocuments.traceCableMap(input.path, input.cable, input.strand);
    },
    ipPlanUsage(filePath) {
      return readIpPlanUsage(toolDocuments.requireToolPath(filePath, "ipplans").path);
    },
    ipPlanNextFree(input) {
      return readNextFree(toolDocuments.requireToolPath(input.path, "ipplans").path, input);
    },
    ipPlanConfig(input) {
      return readIpPlanConfig(toolDocuments.requireToolPath(input.path, "ipplans").path, input);
    },
    cableMapCheckNeighbors(input) {
      return checkCableMapNeighbors(input);
    },
    ipPlanCheckConfig(input) {
      return checkConfigText(toolDocuments.requireToolPath(input.path, "ipplans").path, input);
    },
    ipPlanRetag(input) {
      return retagIpPlanDiagrams(toolDocuments.requireToolPath(input.path, "ipplans").path, parseRetagChanges(input.changes));
    },
    linkedIdUsage(kind, filePath) {
      return readLinkedIdUsage(kind, toolDocuments.requireToolPath(filePath, kind === "cable" ? "cablemaps" : "circuits").path);
    },
    linkedIdRetag(kind, input) {
      const target = toolDocuments.requireToolPath(input.path, kind === "cable" ? "cablemaps" : "circuits");
      return retagLinkedIdDiagrams(kind, target.path, parseLinkedIdChanges(input.changes, kind === "cable" ? "Cable ID" : "circuit ID"));
    },
    deviceUsage(input) {
      return readDeviceUsage(toolDocuments.requireToolPath(input.path, "racks").path, input.device);
    },
    impact(items) {
      return readImpact({ kind: items.map((item) => item.kind), path: items.map((item) => item.path), id: items.map((item) => item.id) });
    },
    impactRunbook(input) {
      return createImpactRunbook(input);
    },
    freePorts(input) {
      return readFreePorts(toolDocuments.requireToolPath(input.path, "racks").path, input);
    },
    rackSpace(input) {
      return readRackSpace(toolDocuments.requireToolPath(input.path, "racks").path, input);
    },
    portUsage(input) {
      return readPortUsage(toolDocuments.requireToolPath(input.path, "racks").path, input.device);
    },
    deviceRename(input) {
      return renameDevices(toolDocuments.requireToolPath(input.path, "racks").path, parseDeviceRenames(input.changes));
    },
    diagramTags(filePath) {
      return readDiagramTags(filePath);
    },
    diagramTagsUpdate(input) {
      return updateDiagramTags(input.path, parseTagChanges(input.changes), input.expectedHash);
    },
    diagramInspect(input) {
      return inspectDiagramElement(input.path, input.ref);
    },
    diagramLink(input) {
      return linkDiagramDocument(input.path, input.document, input.expectedHash);
    },
    diagramUnlink(input) {
      return unlinkDiagramDocument(input.path, input.document, input.expectedHash);
    },
  };
}

function optionalPage(page?: { limit?: number; cursor?: string } | null): ListPage | null {
  if (!page || (page.limit == null && !page.cursor)) return null;
  return readListPageValues(page.limit == null ? undefined : String(page.limit), page.cursor);
}
