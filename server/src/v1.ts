import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { Router } from "express";
import { importDiagramData } from "./diagramData.js";
import { renderWithLabels, sourceWithBakedLabels } from "./diagramLabelSource.js";
import { createGeneratedDiagram, importInputFromBody, refreshGeneratedDiagram, upsertGeneratedDiagram } from "./diagramDataFiles.js";
import { normalizeLintRules, type LintRuleId } from "./diagramLint.js";
import { lintDiagramSource, unsavableDiagramMessage } from "./mermaidSyntax.js";
import { readLinkedDoc } from "./linkedDocLoader.js";
import { lintWorkspaceCached } from "./diagramLintCache.js";
import { lintDocument, lintDocuments } from "./documentHealth.js";
import { toolKindOfPath } from "./toolKinds.js";
import fs from "node:fs/promises";
import { resolveSafePath } from "./paths.js";
import * as store from "./fsStore.js";
import { sendError } from "./httpError.js";
import { buildOpenApiSpec, openApiPath, TOOL_OPERATIONS, V1_ROUTES, type ToolAction, type V1Route, type V1Scope } from "./openapi.js";
import * as toolDocuments from "./toolDocuments.js";
import type { ToolKind } from "./toolKinds.js";
import {
  inspectDiagramElement,
  linkDiagramDocument,
  parseTagChanges,
  readDiagramTags,
  unlinkDiagramDocument,
  updateDiagramTags,
} from "./diagramTagsStore.js";
import { readIpPlanUsage, parseRetagChanges, retagIpPlanDiagrams } from "./ipplans/usage.js";
import { createImpactRunbook, readImpact } from "./impactStore.js";
import { readFreePorts, readRackSpace } from "./rackFinders.js";
import { parseDeviceRenames, readDeviceUsage, readPortUsage, renameDevices } from "./deviceUsageStore.js";
import { parseLinkedIdChanges, readLinkedIdUsage, retagLinkedIdDiagrams } from "./linkedIdUsageStore.js";
import { checkCableMapNeighbors } from "./cableMap/neighborCheckStore.js";
import { linkSiteDocuments } from "./sites/crossLinksStore.js";
import { archiveContentType, exportSiteArchive } from "./sites/exportArchive.js";
import { readSiteOverview } from "./sites/overview.js";
import { checkConfigText, readIpPlanConfig, readNextFree } from "./ipplans/planTools.js";
import {
  GRAPH_SCHEMA_FILE,
  NETWORK_SCHEMA_FILE,
  readPublishedSchema,
  schemaIdForRequest,
  withRequestSchemaId,
} from "./publishedSchemas.js";
import { createRateLimiter, defaultRenderRate, type RateLimit, type RenderFormat } from "./renderDiagram.js";
import * as search from "./search.js";
import * as historyApi from "./historyApi.js";
import { applyReplace, previewReplace, undoReplace } from "./replace.js";
import { readListPage, slicePage } from "./pageQuery.js";
import { httpFail } from "./storage.js";
import { authenticateToken, bearerValue, type AuthenticatedToken } from "./tokens.js";
import { installedTranslators, loadTranslators, prepareConvert } from "./translators/index.js";
import { installedExporters, prepareExport } from "./exporters/index.js";
import { findValueInLibrary, readFindRequest } from "./valueFindStore.js";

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

export type MountV1Options = {
  renderRate?: RateLimit;
  /** Shared with `/mcp` so both render paths use one per-token budget. */
  renderLimiter?: ReturnType<typeof createRateLimiter>;
};

type AuthedRequest = Request & { apiToken?: AuthenticatedToken };

function jsonObject(req: Request, res: Response): req is Request & { body: Record<string, unknown> } {
  if (req.body == null) {
    req.body = {};
    return true;
  }
  if (typeof req.body !== "object" || Array.isArray(req.body)) {
    res.status(400).json({ error: "JSON object required", code: "invalid" });
    return false;
  }
  return true;
}

function requireScope(scope: V1Scope): RequestHandler {
  return async (req, res, next) => {
    if (scope === "public") {
      next();
      return;
    }
    try {
      const presented = bearerValue(req.header("authorization"));
      if (!presented) {
        res.status(401).json({ error: "Unauthorized", code: "unauthorized" });
        return;
      }
      const token = await authenticateToken(presented);
      if (!token) {
        res.status(401).json({ error: "Unauthorized", code: "unauthorized" });
        return;
      }
      if (scope === "write" && token.scope !== "read-write") {
        res.status(403).json({ error: "This token cannot write.", code: "forbidden" });
        return;
      }
      (req as AuthedRequest).apiToken = token;
      next();
    } catch (err) {
      sendError(res, err);
    }
  };
}

function sendSchema(req: Request, res: Response, filePath: string, kind: "network" | "graph"): void {
  const socketPort = req.socket?.localPort;
  const fallback = typeof socketPort === "number" && socketPort > 0 ? socketPort : 8787;
  const id = schemaIdForRequest(kind, req.header("host"), req.protocol, fallback);
  const body = withRequestSchemaId(readPublishedSchema(filePath), id);
  res.setHeader("Content-Type", "application/schema+json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(body);
}

function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch((err: unknown) => {
      if (res.headersSent) return;
      sendError(res, err);
    });
  };
}

function queryFlag(value: unknown, name: string): boolean | undefined {
  if (value == null) return undefined;
  const text = String(value);
  if (text === "1" || text === "true") return true;
  if (text === "0" || text === "false") return false;
  throw httpFail(400, `${name} must be 0 or 1`, "invalid");
}

function readPath(value: unknown, label = "path"): string {
  if (typeof value !== "string" || !value.trim()) throw httpFail(400, `${label} is required`, "invalid");
  return value;
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value == null) return undefined;
  if (typeof value !== "string") throw httpFail(400, `${label} must be a string`, "invalid");
  return value;
}

function updateLinksFlag(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value !== "boolean") throw httpFail(400, "updateLinks must be a boolean", "invalid");
  return value;
}

type TreeNode = { type: string; path: string; children?: TreeNode[] };

function walkFiles(nodes: TreeNode[]): TreeNode[] {
  const files: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "folder" && node.children) files.push(...walkFiles(node.children));
    else if (node.type === "file") files.push(node);
  }
  return files;
}

async function workspaceDiagramPaths(): Promise<string[]> {
  return walkFiles(await store.buildTree()).map((file) => file.path);
}

function readLintRules(value: unknown): Partial<Record<LintRuleId, boolean>> | undefined {
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) throw httpFail(400, "rules must be an object", "invalid");
  const record = value as Record<string, unknown>;
  for (const [key, flag] of Object.entries(record)) {
    if (flag != null && typeof flag !== "boolean") throw httpFail(400, `${key} must be a boolean`, "invalid");
  }
  return normalizeLintRules(record);
}

function readFormat(value: unknown): RenderFormat {
  if (value === "svg" || value === "png") return value;
  throw httpFail(400, "format must be svg or png", "invalid");
}

const MAX_EXPORT_FILES = 500;
const MAX_EXPORT_CHARS = 8_000_000;

export const API_CONTRACT_VERSION = "1";

export function mountAutomationApi(app: Express, options: MountV1Options = {}): void {
  app.use("/api/v1", (req, res, next) => {
    const requested = req.header("accept-version");
    if (requested && requested !== API_CONTRACT_VERSION && requested !== "v1") {
      res.status(400).json({
        error: `This server implements API contract ${API_CONTRACT_VERSION}. Accept-Version ${requested} is not supported.`,
        code: "unsupported_version",
      });
      return;
    }
    res.setHeader("X-API-Version", API_CONTRACT_VERSION);
    next();
  });
  const limiter = options.renderLimiter ?? createRateLimiter(options.renderRate ?? defaultRenderRate());
  const handlers: Record<string, RequestHandler> = {
    getOpenApi: asyncHandler(async (_req, res) => {
      await loadTranslators();
      res.json(buildOpenApiSpec());
    }),
    getNetworkSchema: (req, res) => {
      sendSchema(req, res, NETWORK_SCHEMA_FILE, "network");
    },
    getGraphSchema: (req, res) => {
      sendSchema(req, res, GRAPH_SCHEMA_FILE, "graph");
    },
    getWhoami: (req, res) => {
      const token = (req as AuthedRequest).apiToken;
      if (!token) {
        res.status(401).json({ error: "Unauthorized", code: "unauthorized" });
        return;
      }
      res.json({ name: token.name, scope: token.scope });
    },
    listDiagrams: asyncHandler(async (req, res) => {
      const listing = await store.listFolder(String(req.query.path || ""));
      const page = readListPage(req.query as Record<string, unknown>);
      if (!page) {
        res.json(listing);
        return;
      }
      const paged = slicePage([...listing.folders, ...listing.files], page, (node) => node.path);
      res.json({
        path: listing.path,
        folders: paged.items.filter((node) => node.type === "folder"),
        files: paged.items.filter((node) => node.type === "file"),
        nextCursor: paged.nextCursor,
        total: paged.total,
      });
    }),
    searchDiagrams: asyncHandler(async (req, res) => {
      const q = String(req.query.q ?? "");
      queryFlag(req.query.names, "names");
      queryFlag(req.query.regex, "regex");
      if (req.query.contents != null && queryFlag(req.query.contents, "contents") == null) {
        throw httpFail(400, "contents must be 0 or 1", "invalid");
      }
      const page = readListPage(req.query as Record<string, unknown>);
      const result = await search.searchDiagrams({
        q,
        namesOnly: req.query.names === "1" || req.query.names === "true",
        contents: req.query.contents !== "0" && req.query.contents !== "false",
        regex: req.query.regex === "1" || req.query.regex === "true",
        page,
      });
      res.json(result);
    }),
    findValue: asyncHandler(async (req, res) => {
      const { query, kinds } = readFindRequest(req.query as Record<string, unknown>);
      res.json(await findValueInLibrary(query, kinds));
    }),
    getDiagram: asyncHandler(async (req, res) => {
      const labels = req.query.labels;
      if (labels !== undefined && labels !== "bake") throw httpFail(400, "labels must be bake", "invalid");
      const file = await store.readFile(readPath(req.query.path));
      if (labels !== "bake") {
        res.json(file);
        return;
      }
      res.json({ ...file, content: await sourceWithBakedLabels(file.content), labels: "baked" });
    }),
    createDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const filePath = readPath(req.body.path);
      if (typeof req.body.content !== "string") throw httpFail(400, "content must be a string", "invalid");
      await assertSavableDiagram(req.body.content);
      try {
        await store.readFile(filePath);
        throw httpFail(409, "A diagram already exists at that path.", "exists", { path: filePath });
      } catch (err) {
        const status = err && typeof err === "object" && "status" in err ? (err as { status: unknown }).status : undefined;
        if (status !== 404) throw err;
      }
      const written = await store.writeFile(filePath, req.body.content);
      res.status(201).json(written);
    }),
    updateDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const filePath = readPath(req.body.path);
      if (typeof req.body.content !== "string") throw httpFail(400, "content must be a string", "invalid");
      await assertSavableDiagram(req.body.content);
      if (req.body.expectedMtimeMs != null && typeof req.body.expectedMtimeMs !== "number") {
        throw httpFail(400, "expectedMtimeMs must be a number", "invalid");
      }
      if (req.body.expectedHash != null && typeof req.body.expectedHash !== "string") {
        throw httpFail(400, "expectedHash must be a string", "invalid");
      }
      if (req.body.force != null && typeof req.body.force !== "boolean") {
        throw httpFail(400, "force must be a boolean", "invalid");
      }
      const written = await store.writeFile(filePath, req.body.content, {
        expectedMtimeMs: typeof req.body.expectedMtimeMs === "number" ? req.body.expectedMtimeMs : null,
        expectedHash: typeof req.body.expectedHash === "string" ? req.body.expectedHash : null,
        force: req.body.force === true,
      });
      res.json(written);
    }),
    renameDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const from = readPath(req.body.from, "from");
      const to = readPath(req.body.to, "to");
      const result = await store.renameItem(from, to, {
        updateLinks: updateLinksFlag(req.body.updateLinks),
        lockToken: typeof req.body.lockToken === "string" ? req.body.lockToken : null,
        sessionId: typeof req.body.sessionId === "string" ? req.body.sessionId : null,
      });
      res.json(result);
    }),
    moveDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const from = readPath(req.body.from, "from");
      if (req.body.toFolder != null && typeof req.body.toFolder !== "string") {
        throw httpFail(400, "toFolder must be a string", "invalid");
      }
      const toFolder = typeof req.body.toFolder === "string" ? req.body.toFolder : "";
      const result = await store.moveItem(from, toFolder, { updateLinks: updateLinksFlag(req.body.updateLinks) });
      res.json(result);
    }),
    duplicateDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const itemPath = readPath(req.body.path);
      if (req.body.copyData != null && typeof req.body.copyData !== "boolean") {
        throw httpFail(400, "copyData must be a boolean", "invalid");
      }
      const to = optionalString(req.body.to, "to");
      const result = await store.duplicateItem(itemPath, {
        copyData: typeof req.body.copyData === "boolean" ? req.body.copyData : undefined,
        to: to?.trim() ? to : undefined,
      });
      res.status(201).json(result);
    }),
    deleteDiagram: asyncHandler(async (req, res) => {
      if (req.body != null && (typeof req.body !== "object" || Array.isArray(req.body))) {
        res.status(400).json({ error: "JSON object required", code: "invalid" });
        return;
      }
      const itemPath = String(req.query.path || req.body?.path || "");
      if (!itemPath) throw httpFail(400, "path is required", "invalid");
      const confirmLinks = req.query.confirmLinks === "0" || req.body?.confirmLinks === false ? false : true;
      if (req.body?.confirmLinks != null && typeof req.body.confirmLinks !== "boolean") {
        throw httpFail(400, "confirmLinks must be a boolean", "invalid");
      }
      if (req.body?.deleteData != null && typeof req.body.deleteData !== "boolean") {
        throw httpFail(400, "deleteData must be a boolean", "invalid");
      }
      const deleteData = queryFlag(req.query.deleteData, "deleteData") ?? (
        typeof req.body?.deleteData === "boolean" ? req.body.deleteData : undefined
      );
      const deleted = await store.deleteItem(itemPath, { confirmLinks, deleteData });
      res.json({
        path: deleted.path,
        trashed: true,
        ...(deleted.dataKept.length > 0 ? { dataKept: deleted.dataKept, message: deleted.message } : {}),
      });
    }),
    listFolders: asyncHandler(async (req, res) => {
      const listing = await store.listFolder(String(req.query.path || ""));
      const page = readListPage(req.query as Record<string, unknown>);
      if (!page) {
        res.json({ path: listing.path, folders: listing.folders });
        return;
      }
      const paged = slicePage(listing.folders, page, (node) => node.path);
      res.json({ path: listing.path, folders: paged.items, nextCursor: paged.nextCursor, total: paged.total });
    }),
    createFolder: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const created = await store.createFolder(readPath(req.body.path));
      res.status(201).json(created);
    }),
    exportDiagrams: asyncHandler(async (req, res) => {
      const folder = String(req.query.path || "");
      await store.assertExistingFolder(folder);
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
      res.json({ path: folder, files: exported });
    }),
    previewLinkRepairs: asyncHandler(async (_req, res) => {
      res.json(await store.repairDiagramLinks({ dryRun: true, confirm: false }));
    }),
    applyLinkRepairs: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      res.json(await store.repairDiagramLinks(store.repairOptionsFromBody(req.body)));
    }),
    lintWorkspace: asyncHandler(async (req, res) => {
      const requested = optionalString(req.query.path, "path");
      if (requested && toolKindOfPath(requested)) {
        res.json(await lintDocument(requested));
        return;
      }
      const paths = await workspaceDiagramPaths();
      if (requested) {
        const file = await store.readFile(requested);
        res.json({
          path: file.path,
          diagnostics: await lintDiagramSource(file.content, { diagramPaths: paths, sourcePath: file.path, linkedDocs: readLinkedDoc }),
        });
        return;
      }
      const [pass, documents] = await Promise.all([
        lintWorkspaceCached({
          files: paths.map((filePath) => ({ path: filePath })),
          stat: (filePath) => statWorkspaceFile(filePath),
          read: async (filePath) => store.readFile(filePath),
        }),
        lintDocuments(),
      ]);
      res.json({ ...pass, documents });
    }),
    lintSource: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      if (typeof req.body.source !== "string") throw httpFail(400, "source must be a string", "invalid");
      if (req.body.source.length > 512 * 1024) throw httpFail(400, "source is too large", "invalid");
      const sourcePath = optionalString(req.body.sourcePath, "sourcePath");
      let paths = req.body.diagramPaths;
      if (paths == null) paths = await workspaceDiagramPaths();
      if (!Array.isArray(paths) || paths.some((item) => typeof item !== "string")) {
        throw httpFail(400, "diagramPaths must be an array of strings", "invalid");
      }
      const diagramPaths = paths.slice(0, 5000).map((item: string) => item.slice(0, 500));
      res.json({
        diagnostics: await lintDiagramSource(req.body.source, {
          diagramPaths,
          rules: readLintRules(req.body.rules),
          sourcePath,
          linkedDocs: readLinkedDoc,
        }),
      });
    }),
    renderSavedDiagram: asyncHandler(async (req, res) => {
      await sendRender(req, res, limiter, {
        path: readPath(req.query.path),
        format: readFormat(req.query.format),
        background: optionalString(req.query.background, "background"),
        lens: optionalString(req.query.lens, "lens"),
        view: optionalString(req.query.view, "view"),
      });
    }),
    renderDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const pathValue = optionalString(req.body.path, "path");
      const source = optionalString(req.body.source, "source");
      if (pathValue && source != null) throw httpFail(400, "Send path or source, not both.", "invalid");
      if (!pathValue && source == null) throw httpFail(400, "path or source is required", "invalid");
      await sendRender(req, res, limiter, {
        path: pathValue,
        source,
        format: readFormat(req.body.format),
        background: optionalString(req.body.background, "background"),
        lens: optionalString(req.body.lens, "lens"),
        view: optionalString(req.body.view, "view"),
      });
    }),
    listTranslators: asyncHandler(async (req, res) => {
      const translators = await installedTranslators();
      const page = readListPage(req.query as Record<string, unknown>);
      if (!page) {
        res.json({ translators });
        return;
      }
      const paged = slicePage(translators, page, (item) => item.id);
      res.json({ translators: paged.items, nextCursor: paged.nextCursor, total: paged.total });
    }),
    listExporters: asyncHandler(async (req, res) => {
      const exporters = await installedExporters();
      const page = readListPage(req.query as Record<string, unknown>);
      if (!page) {
        res.json({ exporters });
        return;
      }
      const paged = slicePage(exporters, page, (item) => item.id);
      res.json({ exporters: paged.items, nextCursor: paged.nextCursor, total: paged.total });
    }),
    exportTarget: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const header = req.header("content-length");
      const declared = header && /^\d+$/.test(header) ? Number(header) : 0;
      const actual = Buffer.byteLength(JSON.stringify(req.body ?? null));
      const prepared = await prepareExport({
        target: String(req.params.target ?? ""),
        body: req.body,
        bytes: Math.max(declared, actual),
        readText: (filePath) => store.readExportInput(filePath),
      });
      res.json(prepared);
    }),
    convertSource: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const token = (req as AuthedRequest).apiToken;
      const header = req.header("content-length");
      const declared = header && /^\d+$/.test(header) ? Number(header) : 0;
      const actual = Buffer.byteLength(JSON.stringify(req.body ?? null));
      const prepared = await prepareConvert({
        source: String(req.params.source ?? ""),
        body: req.body,
        query: req.query as Record<string, unknown>,
        bytes: Math.max(declared, actual),
        canWrite: token?.scope === "read-write",
      });
      if (!prepared.upsert) {
        res.json(prepared.body);
        return;
      }
      const saved = await upsertGeneratedDiagram(prepared.upsert);
      res.status(saved.created ? 201 : 200).json({ ...prepared.body, upsert: saved });
    }),
    previewGenerate: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      res.json(importDiagramData(importInputFromBody(req.body)));
    }),
    generateDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      if (typeof req.body.path !== "string" || !req.body.path.trim()) {
        throw httpFail(400, "path is required", "invalid");
      }
      if (req.body.storeData != null && typeof req.body.storeData !== "boolean") {
        throw httpFail(400, "storeData must be a boolean", "invalid");
      }
      if (req.body.dataName != null && typeof req.body.dataName !== "string") {
        throw httpFail(400, "dataName must be a string", "invalid");
      }
      const created = await createGeneratedDiagram({
        ...importInputFromBody(req.body),
        path: req.body.path,
        storeData: req.body.storeData,
        dataName: req.body.dataName,
        split: req.body.split === true,
        acceptProposal: req.body.acceptProposal === true,
        childName: typeof req.body.childName === "string" ? req.body.childName : undefined,
      });
      res.status(201).json(created);
    }),
    upsertDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      if (typeof req.body.path !== "string" || !req.body.path.trim()) {
        throw httpFail(400, "path is required", "invalid");
      }
      if (req.body.storeData != null && typeof req.body.storeData !== "boolean") {
        throw httpFail(400, "storeData must be a boolean", "invalid");
      }
      if (req.body.dataName != null && typeof req.body.dataName !== "string") {
        throw httpFail(400, "dataName must be a string", "invalid");
      }
      const saved = await upsertGeneratedDiagram({
        ...importInputFromBody(req.body),
        path: req.body.path,
        storeData: req.body.storeData,
        dataName: req.body.dataName,
      });
      res.status(saved.created ? 201 : 200).json(saved);
    }),
    refreshDiagram: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      if (typeof req.body.path !== "string" || !req.body.path.trim()) {
        throw httpFail(400, "path is required", "invalid");
      }
      if (req.body.save != null && typeof req.body.save !== "boolean") {
        throw httpFail(400, "save must be a boolean", "invalid");
      }
      if (req.body.writeData != null && typeof req.body.writeData !== "boolean") {
        throw httpFail(400, "writeData must be a boolean", "invalid");
      }
      if (req.body.text != null && typeof req.body.text !== "string") throw httpFail(400, "text must be a string", "invalid");
      if (req.body.edgesText != null && typeof req.body.edgesText !== "string") {
        throw httpFail(400, "edgesText must be a string", "invalid");
      }
      if (req.body.diagramText != null && typeof req.body.diagramText !== "string") {
        throw httpFail(400, "diagramText must be a string", "invalid");
      }
      const refreshed = await refreshGeneratedDiagram({
        path: req.body.path,
        diagramText: req.body.diagramText,
        text: req.body.text,
        edgesText: typeof req.body.edgesText === "string" ? req.body.edgesText : undefined,
        writeData: req.body.writeData,
      });
      if (req.body.save === true) {
        const written = await store.writeFile(refreshed.path, refreshed.mermaid, { force: true });
        res.json({ ...refreshed, saved: true, mtimeMs: written.mtimeMs, hash: written.hash });
        return;
      }
      res.json({ ...refreshed, saved: false });
    }),
    listHistory: asyncHandler(async (req, res) => {
      const full = await historyApi.listHistory(readPath(req.query.path));
      const page = readListPage(req.query as Record<string, unknown>);
      if (!page) {
        res.json(full);
        return;
      }
      const paged = slicePage(full.revisions, page, (revision) => revision.id);
      res.json({ ...full, revisions: paged.items, nextCursor: paged.nextCursor, total: paged.total });
    }),
    diffHistory: asyncHandler(async (req, res) => {
      res.json(await historyApi.diffHistory(String(req.query.path || ""), req.query.from, req.query.to));
    }),
    createBaseline: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const revision = await historyApi.createBaseline(String(req.body.path || ""), req.body, Object.hasOwn(req.body, "note"));
      res.status(201).json(revision);
    }),
    updateBaseline: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      const revision = await historyApi.patchBaseline(String(req.body.path || ""), req.body, {
        name: Object.hasOwn(req.body, "name"),
        note: Object.hasOwn(req.body, "note"),
      });
      res.json(revision);
    }),
    deleteBaseline: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      res.json(await historyApi.deleteBaseline(String(req.body.path || ""), req.body.id));
    }),
    previewReplace: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      res.json(await previewReplace(req.body));
    }),
    applyReplace: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      res.json(await applyReplace(req.body));
    }),
    undoReplace: asyncHandler(async (req, res) => {
      if (!jsonObject(req, res)) return;
      res.json(await undoReplace(req.body));
    }),
  };

  for (const [operationId, tool] of Object.entries(TOOL_OPERATIONS)) {
    handlers[operationId] = toolHandler(tool.kind, tool.action);
  }
  handlers.traceCableMap = asyncHandler(async (req, res) => {
    res.json(await toolDocuments.traceCableMap(req.query.path, req.query.cable, req.query.strand));
  });
  handlers.getRackElevationSvg = asyncHandler(async (req, res) => {
    const svg = await toolDocuments.rackElevationPicture(req.query.path, {
      face: req.query.face,
      row: req.query.row,
      rack: req.query.rack,
      background: req.query.background,
    });
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    // The picture is opened directly in a browser at times. No script runs in it.
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    res.send(svg);
  });
  handlers.getDiagramTags = asyncHandler(async (req, res) => {
    res.json(await readDiagramTags(req.query.path));
  });
  handlers.updateDiagramTags = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    res.json(await updateDiagramTags(req.body.path, parseTagChanges(req.body.changes), req.body.expectedHash));
  });
  handlers.inspectDiagramElement = asyncHandler(async (req, res) => {
    res.json(await inspectDiagramElement(req.query.path, req.query.ref));
  });
  handlers.linkDiagramDocument = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    res.json(await linkDiagramDocument(req.body.path, req.body.document, req.body.expectedHash));
  });
  handlers.unlinkDiagramDocument = asyncHandler(async (req, res) => {
    if (req.body != null && (typeof req.body !== "object" || Array.isArray(req.body))) {
      res.status(400).json({ error: "JSON object required", code: "invalid" });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    res.json(await unlinkDiagramDocument(req.query.path ?? body.path, req.query.document ?? body.document, body.expectedHash));
  });
  handlers.getSiteOverview = asyncHandler(async (req, res) => {
    res.json(await readSiteOverview(req.query.path));
  });
  handlers.linkSiteDocuments = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    res.json(await linkSiteDocuments(req.body));
  });
  handlers.exportSite = asyncHandler(async (req, res) => {
    if (!renderAllowed(req, res, limiter)) return;
    const gone = new AbortController();
    res.on("close", () => gone.abort());
    const archive = await exportSiteArchive(
      { path: req.query.path, format: req.query.format, originals: req.query.originals, data: req.query.data },
      gone.signal,
    );
    res.setHeader("Content-Type", archiveContentType(archive.format));
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(archive.fileName)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-NerdGram-Problems", String(archive.problems.length));
    res.send(archive.bytes);
  });
  handlers.getIpPlanUsage = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "ipplans");
    res.json(await readIpPlanUsage(target.path));
  });
  handlers.getIpPlanNextFree = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "ipplans");
    res.json(await readNextFree(target.path, req.query));
  });
  handlers.getIpPlanConfig = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "ipplans");
    res.json(await readIpPlanConfig(target.path, req.query));
  });
  handlers.checkIpPlanConfig = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    const target = toolDocuments.requireToolPath(req.body.path, "ipplans");
    res.json(await checkConfigText(target.path, req.body));
  });
  handlers.checkCableMapNeighbors = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    res.json(await checkCableMapNeighbors(req.body));
  });
  handlers.retagIpPlanDiagrams = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    const target = toolDocuments.requireToolPath(req.body.path, "ipplans");
    res.json(await retagIpPlanDiagrams(target.path, parseRetagChanges(req.body.changes)));
  });
  handlers.getCableMapUsage = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "cablemaps");
    res.json(await readLinkedIdUsage("cable", target.path));
  });
  handlers.retagCableMapDiagrams = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    const target = toolDocuments.requireToolPath(req.body.path, "cablemaps");
    res.json(await retagLinkedIdDiagrams("cable", target.path, parseLinkedIdChanges(req.body.changes, "Cable ID")));
  });
  handlers.getCircuitInventoryUsage = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "circuits");
    res.json(await readLinkedIdUsage("circuit", target.path));
  });
  handlers.retagCircuitInventoryDiagrams = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    const target = toolDocuments.requireToolPath(req.body.path, "circuits");
    res.json(await retagLinkedIdDiagrams("circuit", target.path, parseLinkedIdChanges(req.body.changes, "circuit ID")));
  });
  handlers.getRackDeviceUsage = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "racks");
    res.json(await readDeviceUsage(target.path, req.query.device));
  });
  handlers.getImpact = asyncHandler(async (req, res) => {
    res.json(await readImpact(req.query));
  });
  handlers.createImpactRunbook = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    res.status(201).json(await createImpactRunbook(req.body));
  });
  handlers.getRackPortUsage = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "racks");
    res.json(await readPortUsage(target.path, req.query.device));
  });
  handlers.getRackFreePorts = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "racks");
    res.json(await readFreePorts(target.path, req.query));
  });
  handlers.getRackSpace = asyncHandler(async (req, res) => {
    const target = toolDocuments.requireToolPath(req.query.path, "racks");
    res.json(await readRackSpace(target.path, req.query));
  });
  handlers.renameRackDevices = asyncHandler(async (req, res) => {
    if (!jsonObject(req, res)) return;
    const target = toolDocuments.requireToolPath(req.body.path, "racks");
    res.json(await renameDevices(target.path, parseDeviceRenames(req.body.changes)));
  });

  const router = Router();
  for (const route of V1_ROUTES) {
    const handler = handlers[route.operationId];
    if (!handler) throw new Error(`Missing /api/v1 handler ${route.operationId}`);
    router[route.method](route.path, requireScope(route.scope), handler);
  }
  app.use("/api/v1", router);
}

function toolHandler(kind: ToolKind, action: ToolAction): RequestHandler {
  switch (action) {
    case "list":
      return asyncHandler(async (req, res) => {
        const items = await toolDocuments.listToolDocuments(kind, {
          q: optionalString(req.query.q, "q"),
          folder: optionalString(req.query.folder, "folder"),
        });
        const page = readListPage(req.query as Record<string, unknown>);
        if (!page) {
          res.json({ kind, documents: items });
          return;
        }
        const paged = slicePage(items, page, (item) => String(item.path));
        res.json({ kind, documents: paged.items, nextCursor: paged.nextCursor, total: paged.total });
      });
    case "get":
      return asyncHandler(async (req, res) => {
        res.json(await toolDocuments.readToolDocument(req.query.path, kind));
      });
    case "create":
      return asyncHandler(async (req, res) => {
        if (!jsonObject(req, res)) return;
        const created = await toolDocuments.createToolDocument(
          { path: req.body.path, document: req.body.document, template: req.body.template, name: req.body.name },
          kind,
        );
        res.status(201).json(created);
      });
    case "update":
      return asyncHandler(async (req, res) => {
        if (!jsonObject(req, res)) return;
        res.json(
          await toolDocuments.putToolDocument(
            { path: req.body.path, document: req.body.document, expectedHash: req.body.expectedHash, force: req.body.force },
            kind,
          ),
        );
      });
    case "delete":
      return asyncHandler(async (req, res) => {
        if (req.body != null && (typeof req.body !== "object" || Array.isArray(req.body))) {
          res.status(400).json({ error: "JSON object required", code: "invalid" });
          return;
        }
        res.json(await toolDocuments.trashToolDocument(req.query.path || req.body?.path, kind));
      });
    case "check":
      return asyncHandler(async (req, res) => {
        res.json(await toolDocuments.checkToolDocument(req.query.path, kind));
      });
    case "csv":
      return asyncHandler(async (req, res) => {
        const exported = await toolDocuments.toolDocumentCsv(req.query.path, kind);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "no-store");
        res.send(exported.csv);
      });
    case "import":
      return asyncHandler(async (req, res) => {
        if (!jsonObject(req, res)) return;
        const imported = await toolDocuments.importToolDocument(
          {
            path: req.body.path,
            text: req.body.text,
            name: req.body.name,
            format: req.body.format,
            overlapNote: req.body.overlapNote,
            force: req.body.force,
          },
          kind,
        );
        res.status(201).json(imported);
      });
    case "templates":
      return asyncHandler(async (req, res) => {
        const templates = await toolDocuments.listToolTemplates(kind);
        const page = readListPage(req.query as Record<string, unknown>);
        if (!page) {
          res.json({ kind, templates });
          return;
        }
        const paged = slicePage(templates, page, (item) => `${item.source}:${item.id}`);
        res.json({ kind, templates: paged.items, nextCursor: paged.nextCursor, total: paged.total });
      });
  }
}

/** Take one render from the token's allowance. False once a 429 is sent. */
function renderAllowed(req: Request, res: Response, limiter: ReturnType<typeof createRateLimiter>): boolean {
  const token = (req as AuthedRequest).apiToken;
  if (!token) throw httpFail(401, "Unauthorized", "unauthorized");
  const decision = limiter.take(token.id);
  if (decision.ok) return true;
  res.setHeader("Retry-After", String(decision.retryAfterSec));
  res.status(429).json({ error: "Too many render requests.", code: "rate_limited" });
  return false;
}

async function sendRender(
  req: Request,
  res: Response,
  limiter: ReturnType<typeof createRateLimiter>,
  input: { path?: string; source?: string; format: RenderFormat; background?: string; lens?: string; view?: string },
): Promise<void> {
  if (!renderAllowed(req, res, limiter)) return;
  const raw = input.source ?? (await store.readFile(input.path || "")).content;
  const { rendered, plan } = await renderWithLabels(raw, input);
  if (plan) res.setHeader("X-NerdGram-View", encodeURIComponent(plan.name));
  res.setHeader("Content-Type", rendered.contentType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.send(rendered.body);
}

async function assertSavableDiagram(content: string): Promise<void> {
  const message = await unsavableDiagramMessage(content);
  if (message) throw httpFail(400, message, "invalid");
}

export function v1RouteList(): { method: string; path: string; scope: V1Scope; operationId: string }[] {
  return V1_ROUTES.map((route) => ({
    method: route.method,
    path: openApiPath(route),
    scope: route.scope,
    operationId: route.operationId,
  }));
}
