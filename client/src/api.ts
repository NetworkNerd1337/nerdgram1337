import type { DocumentHealthPass, DocumentHealthSummary } from "../../server/src/documentDiagnostics.ts";
import type { CableMapDocument } from "../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../server/src/circuits/model.ts";
import type { RunbookDocument } from "../../server/src/runbooks/model.ts";
import type { RackElevationDocument } from "../../server/src/racks/model.ts";
import type { RackCableUse } from "../../server/src/cableMap/rackCheck.ts";
import type { NeighborCheckResult } from "../../server/src/cableMap/neighborCheck.ts";
import { impactQuery, type ImpactItem } from "./lib/impactItems";
import type { ImpactReport, ImpactSubject } from "../../server/src/impact.ts";
import type { CircuitEnds } from "../../server/src/circuits/ends.ts";
import type { PortUsage } from "../../server/src/racks/portLinks.ts";
import type { PlanForRack } from "../../server/src/ipplans/rackAddresses.ts";
import type { IpPlanDocument } from "../../server/src/ipplans/model.ts";
import type { IpPlanRetag, IpPlanUsage } from "../../server/src/ipplans/links.ts";
import type { SiteDocument, SiteSummary, SiteUse } from "../../server/src/sites/model.ts";
import type { SiteLinkResult } from "../../server/src/sites/crossLinks.ts";
import type { SiteOverview } from "../../server/src/sites/page.ts";
import type { DeviceRename, DeviceRenameResult, DeviceUsage } from "../../server/src/deviceUsage.ts";
import type { LinkedIdKind, LinkedIdRetag, LinkedIdUsage, RetagResult } from "../../server/src/linkedIdUsage.ts";
import type { BookmarkState } from "./lib/bookmarks";
import { trackLockRequest } from "./lib/lockRequests";
import type { LinkRepairPlan } from "../../server/src/diagramLinks.ts";
import type { StylePreset, StylePresetDocument, StyleSnapshot } from "./lib/stylePresets";
import type { SkippedReferenceSync } from "./lib/referenceSkippedSync";
import type { ReplaceApplyResult, ReplacePreview, ReplaceUndoResult } from "./lib/workspaceReplace";
import type { LintDiagnostic } from "../../server/src/diagramLint.ts";
import type { UnreadableDiagram } from "../../server/src/readError.ts";
import type { FindKind, FindResult } from "../../server/src/valueFind.ts";
import type {
  DiagramMeta,
  DiagramSearchResponse,
  FilePayload,
  FileWriteResult,
  NetworkAccess,
  StorageReport,
  ThinHistoryResult,
  BackupEvery,
  BackupRestoreMode,
  BackupRestorePreview,
  BackupRestoreResult,
  BackupStatus,
  CertificateUpload,
  CheckedCertificate,
  HttpsExpiry,
  HttpsRequestDetails,
  HttpsStatus,
  TrustedCertificate,
  TrustedStatus,
  SyncStatus,
  SyncSummary,
  TemplateSummary,
  ThumbnailPayload,
  FolderListing,
  ImportFileResult,
  HistoryDiff,
  HistoryList,
  RevisionSummary,
  TrashItem,
  TreeNode,
  UpdateJob,
  UpdateStatus,
  DataDoctorReport,
  VersionInfo,
} from "./types";

/** A change runbook template saved with Create as template. */
export type RunbookTemplateRecord = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  summary: string[];
  document: unknown;
};

/** A site package on the library list. */
export type SiteListItem = SiteSummary;

/** A change runbook on the library list. */
export type RunbookListItem = {
  path: string;
  name: string;
  mtimeMs: number;
  steps: number;
  changeNumber: string;
  changeType: string;
  state: string;
  plannedStart: string;
  tasks: string[];
  targets: string[];
  preview?: string;
  tags?: string[];
};

/** An IP and VLAN plan template saved with Create as template. */
export type IpPlanTemplateRecord = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  summary: string[];
  document: unknown;
};

/** An IP and VLAN plan on the library list. */
export type IpPlanListItem = {
  path: string;
  name: string;
  mtimeMs: number;
  subnets: number;
  vlans: number;
  site: string;
  owner: string;
  subnetNames: string[];
  vlanNames: string[];
  preview?: string;
  tags?: string[];
};

/** A rack elevation template saved with Create as template. */
export type RacksTemplateRecord = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  summary: string[];
  document: unknown;
};

/** A rack elevation on the library list. */
export type RacksListItem = {
  path: string;
  name: string;
  mtimeMs: number;
  racks: number;
  devices: number;
  pdus: number;
  site: string;
  room: string;
  tenant: string;
  rackNames: string[];
  deviceNames: string[];
  preview?: string;
  tags?: string[];
};

/** A circuit inventory template saved with Create as template. */
export type CircuitTemplateRecord = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  summary: string[];
  document: unknown;
};

export type ListenHostStatus = {
  saved: string;
  persisted: boolean;
  invalid: boolean;
  effectiveHosts: string[];
  /** Bind the saved Host will use on the next start. 127.0.0.1 means 127.0.0.1 and ::1. */
  savedHosts: string[];
  source: "env" | "saved" | "default";
  envHost: string | null;
  envOverrides: boolean;
  docker: boolean;
  readOnly: boolean;
  /** Address this process started with. The restart notice compares `saved` to this. */
  running: string;
  restartNotice: boolean;
  acceptedHosts: string[];
  port: {
    saved: number;
    persisted: boolean;
    invalid: boolean;
    running: number;
    source: "env" | "saved" | "default";
    /** PORT, when it is set. It wins over the saved port. */
    envPort: string | null;
    /** True under npm run dev, which does not use the saved port. */
    development: boolean;
    /** True while the next start would use another port. */
    restartNotice: boolean;
  };
  /** Set while other computers can open this NerdGram. */
  network: NetworkAccess | null;
  /** Only in Docker. `allowedHosts` is NERDGRAM_ALLOWED_HOSTS. */
  container: { start: "compose" | "run" | "podman" | "unknown"; allowedHosts: string[] } | null;
};

export type DataDirStatus = {
  saved: string;
  running: string;
  persisted: boolean;
  source: "env" | "docker" | "saved" | "default";
  envValue: string | null;
  envSource: "shell" | "docker" | null;
  envManaged: boolean;
  docker: boolean;
  githubSync: boolean;
  readOnly: boolean;
  restartNotice: boolean;
  defaultPath: string;
};

export type InstanceStatus = {
  instanceId: string;
  instanceName: string;
  hostname: string;
  configuredName: string | null;
  nameIsDefault: boolean;
};

export type LockConflict = {
  acquiredAt: string | null;
  heartbeatAt: string | null;
  staleAfterMs: number | null;
  instanceId: string | null;
  instanceName: string | null;
  hostname: string | null;
  sameInstance: boolean;
};

export type ForeignImportPage = {
  id: string;
  title: string;
  mermaid: string;
  warnings: string[];
  nodes: number;
  edges: number;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly path?: string;
  readonly suggestedPath?: string;
  readonly files?: string[];
  readonly errors?: { row?: number; path?: string; message: string }[];
  readonly current?: {
    path?: string;
    content: string;
    mtimeMs: number;
    hash: string;
    size: number;
  };
  readonly lock?: LockConflict;
  readonly errno?: string;

  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === "string" ? body.error : `Request failed (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.code = typeof body.code === "string" ? body.code : undefined;
    this.path = typeof body.path === "string" ? body.path : undefined;
    this.suggestedPath = typeof body.suggestedPath === "string" ? body.suggestedPath : undefined;
    this.files = Array.isArray(body.files)
      ? body.files.filter((item): item is string => typeof item === "string")
      : undefined;
    this.errors = Array.isArray(body.errors)
      ? body.errors.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const message = (item as { message?: unknown }).message;
          if (typeof message !== "string" || !message.trim()) return [];
          const row = (item as { row?: unknown }).row;
          const path = (item as { path?: unknown }).path;
          const issue: { row?: number; path?: string; message: string } = { message };
          if (typeof row === "number" && row > 0) issue.row = row;
          if (typeof path === "string" && path.trim()) issue.path = path.trim();
          return [issue];
        })
      : undefined;
    if (body.current && typeof body.current === "object") {
      const current = body.current as Record<string, unknown>;
      if (
        typeof current.content === "string" &&
        typeof current.hash === "string" &&
        typeof current.mtimeMs === "number"
      ) {
        this.current = {
          path: typeof current.path === "string" ? current.path : undefined,
          content: current.content,
          hash: current.hash,
          mtimeMs: current.mtimeMs,
          size: typeof current.size === "number" ? current.size : current.content.length,
        };
      }
    }
    if (body.lock && typeof body.lock === "object") {
      const lock = body.lock as Record<string, unknown>;
      this.lock = {
        acquiredAt: typeof lock.acquiredAt === "string" ? lock.acquiredAt : null,
        heartbeatAt: typeof lock.heartbeatAt === "string" ? lock.heartbeatAt : null,
        staleAfterMs: typeof lock.staleAfterMs === "number" ? lock.staleAfterMs : null,
        instanceId: typeof lock.instanceId === "string" ? lock.instanceId : null,
        instanceName: typeof lock.instanceName === "string" ? lock.instanceName : null,
        hostname: typeof lock.hostname === "string" ? lock.hostname : null,
        sameInstance: lock.sameInstance !== false,
      };
    }
    this.errno = typeof body.errno === "string" ? body.errno : undefined;
  }
}

export type GitServerInput = {
  url: string;
  branch?: string;
  signIn: "token" | "gitlab" | "github-enterprise";
  username?: string;
  token?: string;
  clientId?: string;
  commitName?: string;
  commitEmail?: string;
  allowHttp?: boolean;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(res.status, data);
  }
  return data as T;
}

/** A saved file as bytes, or null when nothing is there. */
async function requestBytes(url: string, signal?: AbortSignal): Promise<{ bytes: Uint8Array<ArrayBuffer>; mtimeMs: number } | null> {
  const res = await fetch(url, { signal, cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))) as Record<string, unknown>);
  return { bytes: new Uint8Array(await res.arrayBuffer()), mtimeMs: Number(res.headers.get("X-Saved-At")) || Date.now() };
}

export const api = {
  tree: () => request<{ tree: TreeNode[] }>("/api/tree"),
  list: (path = "") =>
    request<FolderListing>(`/api/list?path=${encodeURIComponent(path)}`),
  readFile: (path: string) =>
    request<FilePayload>(`/api/file?path=${encodeURIComponent(path)}`),
  /** The data file named by this diagram. Not a general file read. */
  readDiagramSidecar: (diagramPath: string) =>
    request<{ path: string; content: string; bytes: number }>(
      `/api/diagram-sidecar?path=${encodeURIComponent(diagramPath)}`,
    ),
  thumbnail: (path: string) =>
    request<ThumbnailPayload>(`/api/thumbnail?path=${encodeURIComponent(path)}`),
  saveThumbnail: (path: string, cacheKey: string, svg: string) =>
    request<{ path: string; cacheKey: string; mtimeMs: number }>("/api/thumbnail", {
      method: "PUT",
      body: JSON.stringify({ path, cacheKey, svg }),
    }),
  diagramMeta: () => request<{ diagrams: DiagramMeta[] }>("/api/diagram-meta"),
  tags: () => request<{ tags: { tag: string; count: number }[] }>("/api/tags"),
  fonts: () => request<{ fonts: { fontFamily: string; count: number }[] }>("/api/fonts"),
  colors: () => request<{ colors: { color: string; count: number }[] }>("/api/colors"),
  stylePresets: () => request<StylePresetDocument>("/api/style-presets"),
  createStylePreset: (body: { name: string; style: StyleSnapshot; default?: boolean }) =>
    request<StylePresetDocument & { preset: StylePreset }>("/api/style-presets", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateStylePreset: (id: string, body: { name?: string; style?: StyleSnapshot; default?: boolean }) =>
    request<StylePresetDocument & { preset: StylePreset }>(`/api/style-presets/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteStylePreset: (id: string) =>
    request<StylePresetDocument>(`/api/style-presets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: "{}",
    }),
  importStylePresets: (body: {
    version: unknown;
    defaultId?: unknown;
    presets: unknown;
    mode?: "add" | "replace";
  }) =>
    request<StylePresetDocument>("/api/style-presets/import", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  lintSource: (source: string, diagramPaths?: string[], sourcePath?: string) =>
    request<{ diagnostics: LintDiagnostic[] }>("/api/lint", {
      method: "POST",
      body: JSON.stringify({ source, diagramPaths, sourcePath }),
    }),
  diagramLinks: (path: string) =>
    request<{
      path: string;
      linksTo: { path: string | null; target: string; line: number; broken: boolean }[];
      linkedFrom: { path: string; target: string; line: number }[];
    }>(`/api/diagram-links?path=${encodeURIComponent(path)}`),
  diagramLint: () =>
    request<{
      checked: number;
      relinted?: number;
      durationMs?: number;
      cachedAt?: string;
      diagrams: { path: string; diagnostics: LintDiagnostic[] }[];
      unreadable?: UnreadableDiagram[];
      muted?: string[];
      documents?: DocumentHealthPass;
    }>("/api/diagram-lint"),
  diagramLintSummary: () =>
    request<{
      status: "not-checked" | "ready";
      checkedAt: string | null;
      stale: boolean;
      checked: number | null;
      errors: number | null;
      warnings: number | null;
      unreadable: number | null;
      muted: number | null;
      diagrams: { path: string; errors: number; warnings: number; parse: boolean; muted: boolean }[] | null;
      /** Null or absent until the documents have been checked. */
      documents?: DocumentHealthSummary | null;
    }>("/api/diagram-lint/summary"),
  listExporters: () =>
    request<{
      exporters: { id: string; name: string; extension: string; mimeType: string; description: string }[];
    }>("/api/exporters"),
  exportAvailable: (path: string) =>
    request<{ hasNetwork: boolean; path: string | null }>(
      `/api/export/available?path=${encodeURIComponent(path)}`,
    ),
  exportDesign: (target: string, body: { path?: string; input?: unknown }) =>
    request<{
      target: string;
      filename: string;
      text: string;
      mimeType: string;
      warnings: { path: string; message: string }[];
      archive?: { filename: string; mimeType: string; base64: string };
    }>(`/api/export/${encodeURIComponent(target)}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  previewLinkRepairs: () => request<LinkRepairPlan>("/api/link-repairs"),
  applyLinkRepairs: (body: { lockToken?: string | null; choices: { from: string; to: string }[] }) =>
    request<LinkRepairPlan>("/api/link-repairs", {
      method: "POST",
      body: JSON.stringify({
        dryRun: false,
        confirm: true,
        lockToken: body.lockToken ?? undefined,
        choices: body.choices,
      }),
    }),
  search: (query: string, options?: { namesOnly?: boolean; signal?: AbortSignal; limit?: number; cursor?: string | null }) => {
    const params = new URLSearchParams({ q: query });
    if (options?.namesOnly) params.set("names", "1");
    if (options?.limit != null) params.set("limit", String(options.limit));
    if (options?.cursor) params.set("cursor", options.cursor);
    return request<DiagramSearchResponse>(`/api/search?${params.toString()}`, {
      signal: options?.signal,
    });
  },
  /** Finds one value, such as an address, VLAN, or circuit ID, in every document. */
  findValue: (query: string, options?: { kinds?: readonly FindKind[]; signal?: AbortSignal }) => {
    const params = new URLSearchParams({ q: query });
    if (options?.kinds?.length) params.set("kinds", options.kinds.join(","));
    return request<FindResult>(`/api/find?${params.toString()}`, { signal: options?.signal });
  },
  writeFile: (
    path: string,
    content: string,
    options?: {
      expectedMtimeMs?: number;
      expectedHash?: string;
      force?: boolean;
      lockToken?: string | null;
    },
  ) =>
    request<FileWriteResult>("/api/file", {
      method: "PUT",
      body: JSON.stringify({
        path,
        content,
        expectedMtimeMs: options?.expectedMtimeMs,
        expectedHash: options?.expectedHash,
        force: options?.force,
        lockToken: options?.lockToken ?? undefined,
      }),
    }),
  createFolder: (path: string) =>
    request<{ path: string }>("/api/folder", {
      method: "POST",
      body: JSON.stringify({ path }),
    }),
  rename: (
    from: string,
    to: string,
    updateLinks = false,
    lock?: { lockToken?: string | null; sessionId?: string | null },
  ) =>
    request<{ path: string; updated?: string[]; skippedLocked?: string[]; dataFiles?: { from: string; to: string }[] }>("/api/rename", {
      method: "PATCH",
      body: JSON.stringify({
        from,
        to,
        updateLinks,
        ...(lock?.lockToken ? { lockToken: lock.lockToken } : {}),
        ...(lock?.sessionId ? { sessionId: lock.sessionId } : {}),
      }),
    }),
  move: (from: string, toFolder: string, updateLinks = false) =>
    request<{ path: string; updated?: string[]; skippedLocked?: string[]; dataFiles?: { from: string; to: string }[] }>("/api/move", {
      method: "POST",
      body: JSON.stringify({ from, toFolder, updateLinks }),
    }),
  duplicate: (path: string, copyData?: boolean) =>
    request<{ path: string; type: "file" | "folder"; dataFiles?: { from: string; to: string }[] }>("/api/duplicate", {
      method: "POST",
      body: JSON.stringify({ path, ...(copyData == null ? {} : { copyData }) }),
    }),
  listTranslators: () =>
    request<{ translators: { id: string; name: string; formatHint: string; placeholder: string; acceptedExtensions?: string[] }[] }>("/api/translators"),
  convertTranslator: (source: string, body: unknown, signal?: AbortSignal) =>
    request<{ source: string; document: unknown; warnings: { path: string; message: string }[] }>(
      `/api/convert/${encodeURIComponent(source)}`,
      { method: "POST", body: JSON.stringify(body), signal },
    ),
  previewGenerate: (body: {
    text: string;
    format?: string;
    shape?: string;
    mapping?: Record<string, string>;
    edgesText?: string;
    edgesFormat?: string;
    edgesMapping?: Record<string, string>;
    direction?: string;
    grouping?: boolean;
    groupBy?: string;
    localDevice?: string;
    view?: "l3" | "l2" | "layered";
    includeDown?: boolean;
    lensTags?: boolean;
    vlan?: number;
    hosts?: string;
    title?: string;
    sourceFile?: string;
    edgesFile?: string;
  }, signal?: AbortSignal) =>
    request<{
      format: "csv" | "json" | "cdp" | "lldp" | "network" | "route" | "arpmac";
      shape: "links" | "nodes" | "edges" | "graph";
      headers: string[];
      edgesHeaders: string[];
      mapping: Record<string, string>;
      edgesMapping: Record<string, string>;
      errors: { row?: number; path?: string; message: string }[];
      warnings: { row?: number; path?: string; message: string }[];
      mermaid: string;
      counts: { nodes: number; edges: number; groups: number };
      direction: "TD" | "TB" | "LR" | "RL" | "BT";
      grouping: boolean;
      model?: import("../../server/src/diagramData.ts").GraphModel;
    }>("/api/generate/preview", {
      method: "POST",
      body: JSON.stringify(body),
      signal,
    }),
  createGenerate: (body: {
    text: string;
    path: string;
    format?: string;
    shape?: string;
    mapping?: Record<string, string>;
    edgesText?: string;
    edgesMapping?: Record<string, string>;
    direction?: string;
    grouping?: boolean;
    groupBy?: string;
    localDevice?: string;
    view?: "l3" | "l2" | "layered";
    includeDown?: boolean;
    lensTags?: boolean;
    vlan?: number;
    hosts?: string;
    title?: string;
    description?: string;
    sourceFile?: string;
    storeData?: boolean;
    dataName?: string;
    split?: boolean;
    acceptProposal?: boolean;
    childName?: string;
  }) =>
    request<{ path: string; dataPath: string; edgesPath: string; mermaid: string }>("/api/generate", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  refreshGenerate: (body: {
    path: string;
    diagramText?: string;
    text?: string;
    edgesText?: string;
    writeData?: boolean;
  }) =>
    request<{
      path: string;
      dataPath: string;
      mermaid: string;
      warnings: { row?: number; path?: string; message: string }[];
      counts: { nodes: number; edges: number; groups: number };
      diff: {
        nodes: {
          added: { id: string; label: string }[];
          removed: { id: string; label: string }[];
          changed: { id: string; label: string; before: string; after: string; fields: string[] }[];
        };
        edges: {
          added: { source: string; target: string; label: string }[];
          removed: { source: string; target: string; label: string }[];
          changed: { source: string; target: string; before: string; after: string }[];
        };
      };
    }>("/api/generate/refresh", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  importFiles: (
    folder: string,
    files: { name: string; text: string; onCollision?: "rename" | "skip" | "replace" }[],
  ) =>
    request<{ folder: string; results: ImportFileResult[] }>("/api/import", {
      method: "POST",
      body: JSON.stringify({ folder, files }),
    }),
  importForeign: (name: string, bytes: Uint8Array) => {
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    return request<{ ok: true; kind: string; label: string; pages: ForeignImportPage[] }>(
      `/api/import/foreign?name=${encodeURIComponent(name)}`,
      {
        method: "POST",
        body,
        headers: { "Content-Type": "application/octet-stream" },
      },
    );
  },
  delete: (path: string, confirmLinks = false, deleteData?: boolean) =>
    request<{
      path?: string;
      trashed?: boolean;
      message?: string;
      dataKept?: { file: string; diagrams: string[] }[];
    }>(
      `/api/item?path=${encodeURIComponent(path)}${confirmLinks ? "&confirmLinks=1" : ""}${
        deleteData == null ? "" : `&deleteData=${deleteData ? "1" : "0"}`
      }`,
      { method: "DELETE" },
    ),
  favorites: () => request<{ favorites: string[] }>("/api/favorites"),
  toggleFavorite: (path: string) =>
    request<{ favorites: string[]; favorited: boolean; bookmarks?: BookmarkState }>(
      "/api/favorites/toggle",
      {
        method: "POST",
        body: JSON.stringify({ path }),
      },
    ),
  referenceList: () =>
    request<{
      manifest: {
        lastSyncedAt: string | null;
        attribution: string;
        license: string;
        sources: string[];
        pages: {
          id: string;
          title: string;
          sourceUrl: string;
          filename: string;
          group?: string;
        }[];
      };
      pages: {
        id: string;
        title: string;
        sourceUrl: string;
        filename: string;
        group?: string;
      }[];
      skippedSync?: SkippedReferenceSync | null;
    }>("/api/reference"),
  referencePage: (id: string) =>
    request<{
      id: string;
      title: string;
      sourceUrl: string;
      content: string;
      override: string;
    }>(`/api/reference/page?id=${encodeURIComponent(id)}`),
  referenceOverride: (id: string, text: string) =>
    request<{ override: string }>("/api/reference/override", {
      method: "PUT",
      body: JSON.stringify({ id, text }),
    }),
  trash: () => request<{ items: TrashItem[] }>("/api/trash"),
  restoreTrash: (id: string, options?: { path?: string; overwrite?: boolean }) =>
    request<{ path: string; type: "file" | "folder" }>("/api/trash/restore", {
      method: "POST",
      body: JSON.stringify({
        id,
        path: options?.path,
        overwrite: options?.overwrite,
      }),
    }),
  purgeTrash: (id: string) =>
    request<void>(`/api/trash/item?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  emptyTrash: () =>
    request<{ purged: number }>("/api/trash/empty", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  history: (path: string) =>
    request<HistoryList>(`/api/history?path=${encodeURIComponent(path)}`),
  historyRevision: (path: string, id: string) =>
    request<RevisionSummary & { content: string }>(
      `/api/history/revision?path=${encodeURIComponent(path)}&id=${encodeURIComponent(id)}`,
    ),
  historyDiff: (path: string, from: string, to: string) =>
    request<HistoryDiff>(
      `/api/history/diff?path=${encodeURIComponent(path)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  saveBaseline: (body: { path: string; id?: string; name: string; note?: string }) =>
    request<RevisionSummary>("/api/history/baseline", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateBaseline: (body: { path: string; id: string; name?: string; note?: string }) =>
    request<RevisionSummary>("/api/history/baseline", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  removeBaseline: (path: string, id: string) =>
    request<{ path: string; id: string; pruned: boolean; revision: RevisionSummary | null }>(
      "/api/history/baseline",
      {
        method: "DELETE",
        body: JSON.stringify({ path, id }),
      },
    ),
  restoreRevision: (path: string, id: string, lockToken?: string | null) =>
    request<FileWriteResult & { content: string }>("/api/history/restore", {
      method: "POST",
      body: JSON.stringify({ path, id, lockToken: lockToken ?? undefined }),
    }),
  acquireLock: (path: string, sessionId: string) =>
    trackLockRequest(path, (requestId) => request<{
      path: string;
      token: string;
      sessionId: string;
      heartbeatAt: string;
      acquiredAt: string;
      heartbeatEveryMs: number;
      staleAfterMs: number;
    }>("/api/lock", {
      method: "POST",
      body: JSON.stringify({ path, sessionId, requestId }),
    })),
  /**
   * Ask for the lock without a 423 while another window still holds it.
   * A held lock is `{ held: true }` so a retry does not log a failed request.
   */
  pollLock: (path: string, sessionId: string) =>
    trackLockRequest(path, (requestId) => request<
      | {
          held: true;
          error: string;
          code: string;
          lock?: LockConflict;
        }
      | {
          path: string;
          token: string;
          sessionId: string;
          heartbeatAt: string;
          acquiredAt: string;
          heartbeatEveryMs: number;
          staleAfterMs: number;
        }
    >("/api/lock", {
      method: "POST",
      body: JSON.stringify({ path, sessionId, requestId, poll: true }),
    })),
  heartbeatLock: (path: string, token: string) =>
    request<{
      token: string;
      sessionId: string;
      heartbeatEveryMs: number;
      staleAfterMs: number;
    }>("/api/lock/heartbeat", {
      method: "POST",
      body: JSON.stringify({ path, token }),
    }),
  releaseLock: (path: string, token: string, init?: { keepalive?: boolean }) =>
    request<void>("/api/lock/release", {
      method: "POST",
      body: JSON.stringify({ path, token }),
      keepalive: init?.keepalive,
    }),
  takeoverLock: (path: string, sessionId: string) =>
    trackLockRequest(path, (requestId) => request<{
      path: string;
      token: string;
      sessionId: string;
      heartbeatAt: string;
      acquiredAt: string;
      heartbeatEveryMs: number;
      staleAfterMs: number;
    }>("/api/lock/takeover", {
      method: "POST",
      body: JSON.stringify({ path, sessionId, requestId }),
    })),
  bookmarks: () => request<BookmarkState>("/api/bookmarks"),
  setBookmarks: (body: BookmarkState) =>
    request<BookmarkState>("/api/bookmarks", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  templates: () => request<{ templates: TemplateSummary[] }>("/api/templates"),
  cableTemplates: () =>
    request<{ templates: { id: string; title: string; description: string; tags: string[]; category: string; document: unknown }[] }>(
      "/api/cable-templates",
    ),
  readCableTemplate: (id: string) =>
    request<{ id: string; title: string; description: string; tags: string[]; document: unknown }>(
      `/api/cable-templates/${encodeURIComponent(id)}`,
    ),
  createCableTemplate: (body: {
    name?: string;
    description?: string;
    tags?: string[];
    document: unknown;
    replace?: boolean;
  }) =>
    request<{ id: string; title: string }>("/api/cable-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCableTemplate: (
    id: string,
    body: { name?: string; description?: string; tags?: string[]; document: unknown },
  ) =>
    request<{ id: string; title: string }>(`/api/cable-templates/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  renameCableTemplate: (id: string, name: string) =>
    request<{ id: string; title: string }>(`/api/cable-templates/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteCableTemplate: (id: string) =>
    request<void>(`/api/cable-templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  circuitTemplates: () =>
    request<{ templates: CircuitTemplateRecord[] }>("/api/circuit-templates"),
  readCircuitTemplate: (id: string) =>
    request<CircuitTemplateRecord>(`/api/circuit-templates/${encodeURIComponent(id)}`),
  createCircuitTemplate: (body: {
    name?: string;
    description?: string;
    tags?: string[];
    document: CircuitInventoryDocument;
    replace?: boolean;
  }) =>
    request<CircuitTemplateRecord>("/api/circuit-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  renameCircuitTemplate: (id: string, name: string) =>
    request<CircuitTemplateRecord>(`/api/circuit-templates/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteCircuitTemplate: (id: string) =>
    request<void>(`/api/circuit-templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  runbookTemplates: () =>
    request<{ templates: RunbookTemplateRecord[] }>("/api/runbook-templates"),
  readRunbookTemplate: (id: string) =>
    request<RunbookTemplateRecord>(`/api/runbook-templates/${encodeURIComponent(id)}`),
  createRunbookTemplate: (body: {
    name?: string;
    description?: string;
    tags?: string[];
    document: RunbookDocument;
    replace?: boolean;
  }) =>
    request<RunbookTemplateRecord>("/api/runbook-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  renameRunbookTemplate: (id: string, name: string) =>
    request<RunbookTemplateRecord>(`/api/runbook-templates/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteRunbookTemplate: (id: string) =>
    request<void>(`/api/runbook-templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  racksTemplates: () =>
    request<{ templates: RacksTemplateRecord[] }>("/api/racks-templates"),
  readRacksTemplate: (id: string) =>
    request<RacksTemplateRecord>(`/api/racks-templates/${encodeURIComponent(id)}`),
  createRacksTemplate: (body: {
    name?: string;
    description?: string;
    tags?: string[];
    document: RackElevationDocument;
    replace?: boolean;
  }) =>
    request<RacksTemplateRecord>("/api/racks-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  renameRacksTemplate: (id: string, name: string) =>
    request<RacksTemplateRecord>(`/api/racks-templates/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteRacksTemplate: (id: string) =>
    request<void>(`/api/racks-templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  ipPlanTemplates: () =>
    request<{ templates: IpPlanTemplateRecord[] }>("/api/ipplans-templates"),
  readIpPlanTemplate: (id: string) =>
    request<IpPlanTemplateRecord>(`/api/ipplans-templates/${encodeURIComponent(id)}`),
  createIpPlanTemplate: (body: {
    name?: string;
    description?: string;
    tags?: string[];
    document: IpPlanDocument;
    replace?: boolean;
  }) =>
    request<IpPlanTemplateRecord>("/api/ipplans-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  renameIpPlanTemplate: (id: string, name: string) =>
    request<IpPlanTemplateRecord>(`/api/ipplans-templates/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteIpPlanTemplate: (id: string) =>
    request<void>(`/api/ipplans-templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  createTemplate: (body: { content?: string; path?: string; name?: string; description?: string; tags?: string[]; replace?: boolean }) =>
    request<TemplateSummary>("/api/templates", { method: "POST", body: JSON.stringify(body) }),
  saveTemplate: (id: string, content: string) =>
    request<TemplateSummary>(`/api/templates/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  renameTemplate: (id: string, name: string) =>
    request<TemplateSummary>(`/api/templates/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteTemplate: (id: string) =>
    request<void>(`/api/templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
  template: (id: string) =>
    request<TemplateSummary>(`/api/templates/${encodeURIComponent(id)}`),
  createFromTemplate: (id: string, body: { name?: string; folder?: string }) =>
    request<FileWriteResult & { templateId: string }>(
      `/api/templates/${encodeURIComponent(id)}/use`,
      {
        method: "POST",
        body: JSON.stringify({
          name: body.name ?? "",
          folder: body.folder ?? "",
        }),
      },
    ),
  https: () => request<HttpsStatus>("/api/https"),
  trustedServers: () => request<TrustedStatus>("/api/trusted-servers"),
  checkTrustedServer: (certificate: string) =>
    request<{ certificates: TrustedCertificate[] }>("/api/trusted-servers/check", { method: "POST", body: JSON.stringify({ certificate }) }),
  addTrustedServer: (certificate: string) =>
    request<TrustedStatus & { added: TrustedCertificate[] }>("/api/trusted-servers", { method: "POST", body: JSON.stringify({ certificate }) }),
  removeTrustedServer: (id: string) => request<TrustedStatus>(`/api/trusted-servers/${encodeURIComponent(id)}`, { method: "DELETE" }),
  checkCertificate: (upload: CertificateUpload) =>
    request<CheckedCertificate>("/api/https/check", { method: "POST", body: JSON.stringify(upload) }),
  saveCertificate: (upload: CertificateUpload) => request<HttpsStatus>("/api/https", { method: "POST", body: JSON.stringify(upload) }),
  generateCertificate: (names: string[], keySize: number, autoRenew: boolean) =>
    request<HttpsStatus>("/api/https/generate", { method: "POST", body: JSON.stringify({ names, keySize, autoRenew }) }),
  createSigningRequest: (details: HttpsRequestDetails) => request<HttpsStatus>("/api/https/request", { method: "POST", body: JSON.stringify(details) }),
  deleteSigningRequest: (id: string) => request<HttpsStatus>(`/api/https/request/${encodeURIComponent(id)}`, { method: "DELETE" }),
  setAutoRenew: (enabled: boolean) => request<HttpsStatus>("/api/https/auto-renew", { method: "PUT", body: JSON.stringify({ enabled }) }),
  httpsExpiry: () => request<HttpsExpiry>("/api/https/expiry"),
  removeCertificate: () => request<HttpsStatus>("/api/https", { method: "DELETE" }),
  backups: () => request<BackupStatus>("/api/backups"),
  saveBackupSettings: (input: { folder?: string; every?: BackupEvery; keep?: number }) =>
    request<BackupStatus>("/api/backups/settings", { method: "POST", body: JSON.stringify(input) }),
  suggestFolders: (typed: string) =>
    request<{ folders: { name: string; path: string }[] }>("/api/backups/folders", { method: "POST", body: JSON.stringify({ typed }) }),
  runBackup: () => request<BackupStatus>("/api/backups/run", { method: "POST", body: "{}" }),
  previewBackup: (name: string) =>
    request<BackupRestorePreview>("/api/backups/preview", { method: "POST", body: JSON.stringify({ name }) }),
  restoreBackup: (name: string, mode: BackupRestoreMode) =>
    request<BackupRestoreResult>("/api/backups/restore", { method: "POST", body: JSON.stringify({ name, mode }) }),
  syncStatus: () => request<SyncStatus>("/api/sync/status"),
  saveGithubClientId: (clientId: string) =>
    request<SyncStatus>("/api/sync/client-id", {
      method: "POST",
      body: JSON.stringify({ clientId }),
    }),
  startGithubDevice: () =>
    request<SyncStatus>("/api/sync/device/start", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  connectGitServer: (input: GitServerInput) =>
    request<SyncStatus>("/api/sync/server", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setCommitAuthor: (input: { name: string; email: string }) =>
    request<SyncStatus>("/api/sync/author", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  connectGithub: (input: { name?: string; private?: boolean; confirmNonEmpty?: boolean; documents?: boolean }) =>
    request<SyncStatus>("/api/sync/connect", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setSyncDocuments: (include: boolean) =>
    request<SyncStatus>("/api/sync/documents", {
      method: "POST",
      body: JSON.stringify({ include }),
    }),
  syncSummary: () => request<SyncSummary>("/api/sync/summary"),
  setAutoPull: (enabled: boolean) =>
    request<SyncStatus>("/api/sync/auto-pull", {
      method: "POST",
      body: JSON.stringify({ enabled }),
    }),
  setOpenWarnings: (enabled: boolean) =>
    request<SyncStatus>("/api/sync/open-warnings", {
      method: "POST",
      body: JSON.stringify({ enabled }),
    }),
  syncNow: () =>
    request<SyncStatus>("/api/sync/now", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  pullGithub: () =>
    request<SyncStatus>("/api/sync/pull", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  resolveGithub: (choices: { path: string; choice: "local" | "remote" | "both" }[]) =>
    request<SyncStatus>("/api/sync/resolve", {
      method: "POST",
      body: JSON.stringify({ choices }),
    }),
  disableGithub: (confirm: boolean) =>
    request<SyncStatus & { disconnected?: boolean; repoRemains?: boolean; grantRevoked?: boolean; revokeUrl?: string }>(
      "/api/sync/disable",
      {
        method: "POST",
        body: JSON.stringify({ confirm }),
      },
    ),
  version: () => request<VersionInfo>("/api/version"),
  docPage: (path: string) =>
    request<{ path: string; markdown: string }>(`/api/docs/page?path=${encodeURIComponent(path)}`),
  storage: (fresh = false) => request<StorageReport>(`/api/storage${fresh ? "?fresh=1" : ""}`),
  /** The size GitHub reports for the Git sync repository. Null when it does not say. */
  storageRemote: () => request<{ bytes: number | null }>("/api/storage/remote"),
  clearPreviews: () => request<{ removed: number }>("/api/storage/previews/clear", { method: "POST", body: "{}" }),
  previewThinHistory: (keep: number) =>
    request<ThinHistoryResult>("/api/storage/history/preview", { method: "POST", body: JSON.stringify({ keep }) }),
  thinHistory: (keep: number) =>
    request<ThinHistoryResult>("/api/storage/history/thin", { method: "POST", body: JSON.stringify({ keep }) }),
  doctor: () => request<DataDoctorReport>("/api/doctor"),
  restoreQuarantine: (id: string) =>
    request<{ ok: boolean; restored: { id: string; path: string; file: string; reason: string } }>(
      "/api/data/quarantine/restore",
      { method: "POST", body: JSON.stringify({ id }) },
    ),
  updates: () => request<UpdateStatus>("/api/updates"),
  updateJob: () => request<{ job: UpdateJob | null }>("/api/updates/job"),
  checkUpdates: () =>
    request<UpdateStatus>("/api/updates/check", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  updateSettings: (body: { automatic?: boolean; includePrerelease?: boolean; clearSkipped?: boolean }) =>
    request<UpdateStatus>("/api/updates/settings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listenHost: () => request<ListenHostStatus>("/api/host"),
  /** `allowTaken` saves a port that another program is using now. */
  saveListenAddress: (body: { host: string; port: number; allowTaken?: boolean }) =>
    request<ListenHostStatus>("/api/host", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  dataDir: () => request<DataDirStatus>("/api/data-dir"),
  saveDataDir: (path: string) =>
    request<DataDirStatus>("/api/data-dir", {
      method: "POST",
      body: JSON.stringify({ path }),
    }),
  instance: () => request<InstanceStatus>("/api/instance"),
  saveInstanceName: (name: string) =>
    request<InstanceStatus>("/api/instance", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  skipUpdate: () =>
    request<UpdateStatus>("/api/updates/skip", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  laterUpdate: () =>
    request<UpdateStatus>("/api/updates/later", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  applyUpdate: () =>
    request<{ job: UpdateJob }>("/api/updates/apply", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  listTokens: () =>
    request<{
      tokens: {
        id: string;
        name: string;
        prefix: string;
        scope: "read" | "read-write";
        createdAt: string;
        lastUsedAt: string | null;
        revokedAt: string | null;
      }[];
    }>("/api/tokens"),
  createToken: (name: string, scope: "read" | "read-write") =>
    request<{
      token: string;
      tokenMeta: {
        id: string;
        name: string;
        prefix: string;
        scope: "read" | "read-write";
        createdAt: string;
        lastUsedAt: string | null;
        revokedAt: string | null;
      };
    }>("/api/tokens", {
      method: "POST",
      body: JSON.stringify({ name, scope }),
    }),
  revokeToken: (id: string) =>
    request<{
      token: {
        id: string;
        name: string;
        prefix: string;
        scope: "read" | "read-write";
        createdAt: string;
        lastUsedAt: string | null;
        revokedAt: string | null;
      };
    }>(`/api/tokens/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }),
  deleteRevokedToken: (id: string) =>
    request<{ deleted: true; id: string }>(`/api/tokens/${encodeURIComponent(id)}/delete`, {
      method: "POST",
      body: "{}",
    }),
  clearRevokedTokens: () =>
    request<{ deleted: number }>("/api/tokens/clear-revoked", {
      method: "POST",
      body: "{}",
    }),
  replacePreview: (body: {
    find: string;
    replace: string;
    matchCase?: boolean;
    wholeWord?: boolean;
    regex?: boolean;
    includeFrontMatter?: boolean;
    scope?: { folder?: string; recursive?: boolean; paths?: string[] };
  }) =>
    request<ReplacePreview>("/api/replace/preview", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  replaceApply: (body: {
    find: string;
    replace: string;
    matchCase?: boolean;
    wholeWord?: boolean;
    regex?: boolean;
    includeFrontMatter?: boolean;
    files: { path: string; hash: string; skipMatchIds?: string[] }[];
  }) =>
    request<ReplaceApplyResult>("/api/replace/apply", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  replaceUndo: (id: string) =>
    request<ReplaceUndoResult>("/api/replace/undo", {
      method: "POST",
      body: JSON.stringify({ id }),
    }),
  editors: () =>
    request<{
      editors: {
        path: string;
        instanceName: string;
        hostname: string;
        instanceId: string;
        acquiredAt: string;
        stale: boolean;
      }[];
    }>("/api/editors"),
  topology: (path: string, lockToken?: string | null, options?: { rebuild?: boolean }) => {
    const params = new URLSearchParams({ path });
    if (lockToken) params.set("lockToken", lockToken);
    if (options?.rebuild) params.set("rebuild", "1");
    return request<{
      path: string;
      file: string;
      view: "3d" | "2d";
      warning: string;
      fresh: boolean;
      model: {
        devices: {
          id: string;
          name: string;
          platform: string;
          capability: string;
          capabilityClass: string;
          managementIp: string;
          software: string;
          source: boolean;
          unknown?: boolean;
        }[];
        links: {
          id: string;
          localDevice: string;
          localPort: string;
          remoteDevice: string;
          remotePort: string;
          mtu: string;
          note?: string;
        }[];
        kind?: "neighbors" | "ports" | "routing";
        summary?: string;
      } | null;
    }>(`/api/topology?${params.toString()}`);
  },
  ouiStatus: () =>
    request<{
      source: "snapshot" | "cache" | "missing";
      generatedAt: string;
      counts: { "MA-L": number; "MA-M": number; "MA-S": number; CID: number };
      rows: number;
      status?: string;
    }>("/api/oui"),
  syncOui: () =>
    request<{
      rows: number;
      syncedAt: string;
      counts: { "MA-L": number; "MA-M": number; "MA-S": number; CID: number };
    }>("/api/oui/sync", { method: "POST" }),
  createTopology: (path: string, view: "3d" | "2d", lockToken?: string | null) =>
    request<{ path: string; file: string; view: "3d" | "2d" }>("/api/topology", {
      method: "POST",
      body: JSON.stringify({ path, view, lockToken }),
    }),
  deleteTopology: (path: string, lockToken?: string | null) =>
    request<{ path: string; removed: boolean }>("/api/topology", {
      method: "DELETE",
      body: JSON.stringify({ path, lockToken }),
    }),
  referenceSync: () =>
    request<{
      manifest: {
        lastSyncedAt: string | null;
        attribution: string;
        license: string;
        sources: string[];
        pages: {
          id: string;
          title: string;
          sourceUrl: string;
          filename: string;
          group?: string;
        }[];
      };
      pages: {
        id: string;
        title: string;
        sourceUrl: string;
        filename: string;
        group?: string;
      }[];
    }>("/api/reference/sync", { method: "POST" }),
  listCableMaps: () =>
    request<{ maps: { path: string; name: string; mtimeMs: number; runs: number; labels: string[]; preview?: string; tags?: string[] }[] }>(
      "/api/cablemaps",
    ),
  readCableMap: (path: string) =>
    request<{ path: string; hash: string; document: CableMapDocument }>(
      `/api/cablemaps/file?path=${encodeURIComponent(path)}`,
    ),
  writeCableMap: (
    path: string,
    document: CableMapDocument,
    options: { expectedHash?: string; force?: boolean; lockToken?: string | null; keepalive?: boolean } = {},
  ) =>
    request<{ path: string; hash: string; mtimeMs: number }>("/api/cablemaps/file", {
      method: "PUT",
      keepalive: options.keepalive,
      body: JSON.stringify({
        path,
        document,
        expectedHash: options.expectedHash,
        force: options.force,
        lockToken: options.lockToken ?? undefined,
      }),
    }),
  trashCableMap: (path: string, lockToken?: string | null) =>
    request<{ id: string; originalPath: string; name: string }>("/api/cablemaps/file", {
      method: "DELETE",
      body: JSON.stringify({ path, lockToken: lockToken ?? undefined }),
    }),
  checkCableNeighbors: (path: string, output: string, localDevice: string, signal?: AbortSignal) =>
    request<NeighborCheckResult>("/api/cablemaps/check-neighbors", {
      method: "POST",
      body: JSON.stringify({ path, output, ...(localDevice.trim() ? { localDevice: localDevice.trim() } : {}) }),
      signal,
    }),
  exportCableDiagram: (name: string, mermaid: string, folder: string = "") =>
    request<{ path: string }>("/api/cablemaps/diagram", {
      method: "POST",
      body: JSON.stringify({ name, mermaid, folder }),
    }),
  listCircuitInventories: () =>
    request<{
      inventories: {
        path: string;
        name: string;
        mtimeMs: number;
        circuits: number;
        circuitIds: string[];
        carriers: string[];
        preview?: string;
        tags?: string[];
      }[];
    }>("/api/circuits"),
  readCircuitInventory: (path: string) =>
    request<{ path: string; hash: string; document: CircuitInventoryDocument }>(
      `/api/circuits/file?path=${encodeURIComponent(path)}`,
    ),
  writeCircuitInventory: (
    path: string,
    document: CircuitInventoryDocument,
    options: { expectedHash?: string; force?: boolean; lockToken?: string | null; keepalive?: boolean } = {},
  ) =>
    request<{ path: string; hash: string; mtimeMs: number }>("/api/circuits/file", {
      method: "PUT",
      keepalive: options.keepalive,
      body: JSON.stringify({
        path,
        document,
        expectedHash: options.expectedHash,
        force: options.force,
        lockToken: options.lockToken ?? undefined,
      }),
    }),
  listRunbooks: () => request<{ runbooks: RunbookListItem[] }>("/api/runbooks"),
  listStepTargets: () => request<{ targets: string[] }>("/api/runbooks/targets"),
  readRunbook: (path: string) =>
    request<{ path: string; hash: string; document: RunbookDocument }>(`/api/runbooks/file?path=${encodeURIComponent(path)}`),
  writeRunbook: (
    path: string,
    document: RunbookDocument,
    options: { expectedHash?: string; force?: boolean; lockToken?: string | null; keepalive?: boolean } = {},
  ) =>
    request<{ path: string; hash: string; mtimeMs: number }>("/api/runbooks/file", {
      method: "PUT",
      keepalive: options.keepalive,
      body: JSON.stringify({
        path,
        document,
        expectedHash: options.expectedHash,
        force: options.force,
        lockToken: options.lockToken ?? undefined,
      }),
    }),
  listRackElevations: () => request<{ elevations: RacksListItem[] }>("/api/racks"),
  readRackPlans: (path: string) => request<{ path: string; plans: PlanForRack[] }>(`/api/racks/ipplans?path=${encodeURIComponent(path)}`),
  readRackCableUse: (path: string) => request<RackCableUse>(`/api/racks/cablemaps?path=${encodeURIComponent(path)}`),
  readRackElevation: (path: string) =>
    request<{ path: string; hash: string; document: RackElevationDocument }>(`/api/racks/file?path=${encodeURIComponent(path)}`),
  writeRackElevation: (
    path: string,
    document: RackElevationDocument,
    options: { expectedHash?: string; force?: boolean; lockToken?: string | null; keepalive?: boolean } = {},
  ) =>
    request<{ path: string; hash: string; mtimeMs: number }>("/api/racks/file", {
      method: "PUT",
      keepalive: options.keepalive,
      body: JSON.stringify({
        path,
        document,
        expectedHash: options.expectedHash,
        force: options.force,
        lockToken: options.lockToken ?? undefined,
      }),
    }),
  listIpPlans: () => request<{ plans: IpPlanListItem[] }>("/api/ipplans"),
  readIpPlan: (path: string) =>
    request<{ path: string; hash: string; document: IpPlanDocument }>(`/api/ipplans/file?path=${encodeURIComponent(path)}`),
  writeIpPlan: (
    path: string,
    document: IpPlanDocument,
    options: { expectedHash?: string; force?: boolean; lockToken?: string | null; keepalive?: boolean } = {},
  ) =>
    request<{ path: string; hash: string; mtimeMs: number }>("/api/ipplans/file", {
      method: "PUT",
      keepalive: options.keepalive,
      body: JSON.stringify({
        path,
        document,
        expectedHash: options.expectedHash,
        force: options.force,
        lockToken: options.lockToken ?? undefined,
      }),
    }),
  /** Diagrams that link the plan, and the elements that carry its VLANs and subnets. */
  ipPlanUsage: (path: string) => request<IpPlanUsage>(`/api/ipplans/usage?path=${encodeURIComponent(path)}`),
  /** Rewrite changed VLAN IDs and prefixes in the documents each change names. */
  retagIpPlan: (path: string, changes: IpPlanRetag[]) =>
    request<RetagResult>("/api/ipplans/retag", {
      method: "POST",
      body: JSON.stringify({ path, changes }),
    }),
  listSites: () => request<{ sites: SiteListItem[] }>("/api/sites"),
  readSite: (path: string) => request<{ path: string; hash: string; document: SiteDocument }>(`/api/sites/file?path=${encodeURIComponent(path)}`),
  writeSite: (
    path: string,
    document: SiteDocument,
    options: { expectedHash?: string; force?: boolean; lockToken?: string | null; keepalive?: boolean } = {},
  ) =>
    request<{ path: string; hash: string; mtimeMs: number }>("/api/sites/file", {
      method: "PUT",
      keepalive: options.keepalive,
      body: JSON.stringify({
        path,
        document,
        expectedHash: options.expectedHash,
        force: options.force,
        lockToken: options.lockToken ?? undefined,
      }),
    }),
  /** The site page for the document in the editor, saved or not. */
  siteOverview: (path: string, document: SiteDocument, signal?: AbortSignal) =>
    request<SiteOverview>("/api/sites/overview", { method: "POST", signal, body: JSON.stringify({ path, document }) }),
  /** Link documents of a site package to each other. Only the pairs in `links` are changed. */
  linkSiteDocuments: (document: SiteDocument, links: { from: string; to: string }[]) =>
    request<SiteLinkResult>("/api/sites/link", { method: "POST", body: JSON.stringify({ document, links }) }),
  /** The site packages that link a document. */
  siteUses: (path: string) => request<{ sites: SiteUse[] }>(`/api/sites/uses?path=${encodeURIComponent(path)}`),
  /** Add documents to a saved site package. */
  addToSite: (path: string, documents: string[]) =>
    request<{ path: string; added: string[]; already: string[] }>("/api/sites/add", { method: "POST", body: JSON.stringify({ path, documents }) }),
  readSiteOriginal: (path: string, signal?: AbortSignal) => requestBytes(`/api/sites/original?path=${encodeURIComponent(path)}`, signal),
  siteDataFiles: (path: string, signal?: AbortSignal) => request<{ files: string[] }>(`/api/sites/data-files?path=${encodeURIComponent(path)}`, { signal }),
  readSiteDataFile: (diagram: string, path: string, signal?: AbortSignal) =>
    requestBytes(`/api/sites/data-file?diagram=${encodeURIComponent(diagram)}&path=${encodeURIComponent(path)}`, signal),
  /** Diagrams that link a cable map or circuit inventory, and the elements that carry its IDs. */
  linkedIdUsage: (kind: LinkedIdKind, path: string) =>
    request<LinkedIdUsage>(`/api/${kind === "cable" ? "cablemaps" : "circuits"}/usage?path=${encodeURIComponent(path)}`),
  /** What depends on a device, cable, fiber cable, or circuit. */
  readImpact: (items: readonly ImpactItem[]) => request<ImpactReport>(`/api/impact?${impactQuery(items)}`),
  impactSubjects: (query: string) =>
    request<{ subjects: ImpactSubject[]; more: number }>(`/api/impact/subjects?${new URLSearchParams({ q: query }).toString()}`),
  /** Rack devices and circuit cabling across the library, for a circuit inventory's A and Z ends. */
  readCircuitEnds: () => request<CircuitEnds>("/api/circuits/ends"),
  /** Each named device in a rack elevation, with the documents that use it. */
  rackDeviceUsage: (path: string) => request<DeviceUsage>(`/api/racks/usage?path=${encodeURIComponent(path)}`),
  /** Each device port in a rack elevation, with the cable runs and circuits on it. */
  rackPortUsage: (path: string) => request<PortUsage>(`/api/racks/ports?path=${encodeURIComponent(path)}`),
  /** Rename devices in the documents that use them. */
  renameRackDevices: (path: string, changes: DeviceRename[]) =>
    request<DeviceRenameResult>("/api/racks/rename-devices", { method: "POST", body: JSON.stringify({ path, changes }) }),
  /** Rewrite changed Cable IDs or circuit IDs in the documents each change names. */
  retagLinkedIds: (kind: LinkedIdKind, path: string, changes: LinkedIdRetag[]) =>
    request<RetagResult>(`/api/${kind === "cable" ? "cablemaps" : "circuits"}/retag`, {
      method: "POST",
      body: JSON.stringify({ path, changes }),
    }),
};
