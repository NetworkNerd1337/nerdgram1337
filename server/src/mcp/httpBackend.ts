import { localFetch } from "../https/localFetch.js";
import { httpFail } from "../storage.js";
import { trimTrailingSlashes } from "../trim.js";
import type { GenerateArgs, McpBackend, RefreshArgs, RenderArgs } from "./backend.js";
import { TOOL_KIND_INFO, toolExtensionsText, toolKindOfPath, type ToolKind } from "../toolKinds.js";

/** The /api/v1 segment for a tool document path. A path with no tool extension is refused before any call. */
/** Query text for the arguments that were given. */
function givenParams(input: Record<string, unknown>): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(input)) if (value !== undefined && value !== "") query.set(name, String(value));
  return query;
}

function toolSegment(filePath: string, wanted?: ToolKind): ToolKind {
  const kind = toolKindOfPath(filePath);
  if (!kind) throw httpFail(400, `path must end in ${toolExtensionsText()}. Use the diagram tools for .mmd files.`, "invalid");
  if (wanted && kind !== wanted) throw httpFail(400, `A ${TOOL_KIND_INFO[wanted].label} path ends in ${TOOL_KIND_INFO[wanted].ext}.`, "invalid");
  return kind;
}

type TreeNode = { type?: string; path?: string; children?: TreeNode[] };

/**
 * stdio `nerdgram mcp` talks only to `/api/v1`. It does not call the
 * unauthenticated browser routes under `/api`.
 */
export function createHttpBackend(options: { base: string; token: string }): McpBackend {
  const base = trimTrailingSlashes(options.base);
  const token = options.token;

  async function call(method: string, apiPath: string, body?: unknown): Promise<{ json: unknown; bytes: Buffer; contentType: string; headers: Headers }> {
    if (!apiPath.startsWith("/api/v1")) {
      throw httpFail(500, "The MCP proxy only calls /api/v1.", "invalid");
    }
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined || method !== "GET") headers["Content-Type"] = "application/json";
    let response: Response;
    try {
      response = await localFetch(`${base}${apiPath}`, {
        method,
        headers,
        body: body === undefined ? (method === "GET" ? undefined : "{}") : JSON.stringify(body),
        redirect: "error",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw httpFail(503, `Could not reach ${base}. ${message}`, "unreachable");
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") ?? "";
    let json: unknown;
    if (contentType.includes("json") || (!contentType.includes("image/") && bytes.length > 0 && bytes[0] === 0x7b)) {
      try {
        json = JSON.parse(bytes.toString("utf8")) as unknown;
      } catch {
        json = undefined;
      }
    }
    if (!response.ok) {
      const record = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
      const message = typeof record.error === "string" ? record.error : `Request failed (${response.status})`;
      const code = typeof record.code === "string" ? record.code : "invalid";
      const details: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(record)) {
        if (key !== "error" && key !== "code") details[key] = value;
      }
      throw httpFail(response.status, message, code, details);
    }
    return { json, bytes, contentType, headers: response.headers };
  }

  function flag(value: boolean | undefined): string | undefined {
    if (value == null) return undefined;
    return value ? "1" : "0";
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

  function walk(nodes: TreeNode[] | undefined, out: string[]): void {
    for (const node of nodes ?? []) {
      if (node.type === "file" && node.path) out.push(node.path);
      else if (node.type === "folder") walk(node.children, out);
    }
  }

  return {
    async list(folder, page) {
      const query = new URLSearchParams({ path: folder });
      if (page?.limit != null) query.set("limit", String(page.limit));
      if (page?.cursor) query.set("cursor", page.cursor);
      const result = await call("GET", `/api/v1/diagrams?${query.toString()}`);
      return result.json;
    },
    async search(input) {
      const query = new URLSearchParams({ q: input.q });
      const names = flag(input.names);
      const contents = flag(input.contents);
      const regex = flag(input.regex);
      if (names) query.set("names", names);
      if (contents) query.set("contents", contents);
      if (regex) query.set("regex", regex);
      if (input.limit != null) query.set("limit", String(input.limit));
      if (input.cursor) query.set("cursor", input.cursor);
      const result = await call("GET", `/api/v1/search?${query.toString()}`);
      return result.json;
    },
    async find(input) {
      const query = new URLSearchParams({ q: input.q });
      if (input.kinds && input.kinds.length > 0) query.set("kinds", input.kinds.join(","));
      const result = await call("GET", `/api/v1/find?${query.toString()}`);
      return result.json;
    },
    async get(filePath, options) {
      const bake = options?.bakeLabels ? "&labels=bake" : "";
      const result = await call("GET", `/api/v1/diagrams/content?path=${encodeURIComponent(filePath)}${bake}`);
      return result.json;
    },
    async exportFolder(folder) {
      const result = await call("GET", `/api/v1/export?path=${encodeURIComponent(folder)}`);
      return result.json;
    },
    async lint(input) {
      if (input.path && input.source != null) throw httpFail(400, "Send path or source, not both.", "invalid");
      if (input.source != null) {
        const result = await call("POST", "/api/v1/lint", { source: input.source });
        return result.json;
      }
      const query = input.path ? `?path=${encodeURIComponent(input.path)}` : "";
      const result = await call("GET", `/api/v1/lint${query}`);
      return result.json;
    },
    async render(input: RenderArgs) {
      const result = await call("POST", "/api/v1/render", {
        ...(input.path != null ? { path: input.path } : {}),
        ...(input.source != null ? { source: input.source } : {}),
        format: input.format,
        ...(input.background != null ? { background: input.background } : {}),
        ...(input.lens != null ? { lens: input.lens } : {}),
        ...(input.view != null ? { view: input.view } : {}),
      });
      if (input.format === "svg") return { format: "svg", svg: result.bytes.toString("utf8") };
      return { format: "png", png: result.bytes };
    },
    async history(filePath, page) {
      const query = new URLSearchParams({ path: filePath });
      if (page?.limit != null) query.set("limit", String(page.limit));
      if (page?.cursor) query.set("cursor", page.cursor);
      const result = await call("GET", `/api/v1/history?${query.toString()}`);
      return result.json;
    },
    async diff(input) {
      const query = new URLSearchParams({ path: input.path, from: input.from, to: input.to });
      const result = await call("GET", `/api/v1/history/diff?${query.toString()}`);
      return result.json;
    },
    async create(input) {
      const result = await call("POST", "/api/v1/diagrams", input);
      return result.json;
    },
    async put(input) {
      const body = input.expectedHash
        ? { path: input.path, content: input.content, expectedHash: input.expectedHash }
        : { path: input.path, content: input.content, force: true };
      const result = await call("PUT", "/api/v1/diagrams", body);
      return result.json;
    },
    async mkdir(folder) {
      const result = await call("POST", "/api/v1/folders", { path: folder });
      return result.json;
    },
    async rename(input) {
      const result = await call("POST", "/api/v1/diagrams/rename", {
        from: input.from,
        to: input.to,
        updateLinks: input.updateLinks !== false,
      });
      return result.json;
    },
    async move(input) {
      const result = await call("POST", "/api/v1/diagrams/move", {
        from: input.from,
        toFolder: input.toFolder ?? "",
        updateLinks: input.updateLinks !== false,
      });
      return result.json;
    },
    async duplicate(input) {
      const result = await call("POST", "/api/v1/diagrams/duplicate", {
        path: input.path,
        ...(input.copyData != null ? { copyData: input.copyData } : {}),
        ...(input.to?.trim() ? { to: input.to } : {}),
      });
      return result.json;
    },
    async trash(input) {
      const result = await call("DELETE", "/api/v1/diagrams", {
        path: input.path,
        ...(input.deleteData != null ? { deleteData: input.deleteData } : {}),
        ...(input.confirmLinks != null ? { confirmLinks: input.confirmLinks } : {}),
      });
      return result.json;
    },
    async generate(input) {
      const result = await call("POST", "/api/v1/generate", generateBody(input));
      return result.json;
    },
    async upsert(input) {
      const result = await call("POST", "/api/v1/generate/upsert", generateBody(input));
      return result.json;
    },
    async refresh(input: RefreshArgs) {
      const result = await call("POST", "/api/v1/generate/refresh", {
        path: input.path,
        ...(input.data != null ? { text: input.data } : {}),
        ...(input.edgesText != null ? { edgesText: input.edgesText } : {}),
        writeData: input.data != null,
        save: true,
      });
      return result.json;
    },
    async replacePreview(input) {
      const result = await call("POST", "/api/v1/replace/preview", input);
      return result.json;
    },
    async replaceApply(input) {
      const result = await call("POST", "/api/v1/replace/apply", input);
      return result.json;
    },
    async baseline(input) {
      const result = await call("POST", "/api/v1/history/baseline", {
        path: input.path,
        ...(input.name != null ? { name: input.name } : {}),
        ...(input.note != null ? { note: input.note } : {}),
        ...(input.id != null ? { id: input.id } : {}),
      });
      return result.json;
    },
    async documents(input) {
      const query = new URLSearchParams();
      if (input.q) query.set("q", input.q);
      if (input.folder) query.set("folder", input.folder);
      if (input.limit != null) query.set("limit", String(input.limit));
      if (input.cursor) query.set("cursor", input.cursor);
      const suffix = query.toString();
      const result = await call("GET", `/api/v1/${input.kind}${suffix ? `?${suffix}` : ""}`);
      return result.json;
    },
    async documentGet(filePath) {
      const kind = toolSegment(filePath);
      const result = await call("GET", `/api/v1/${kind}/content?path=${encodeURIComponent(filePath)}`);
      return result.json;
    },
    async documentCreate(input) {
      const kind = toolSegment(input.path);
      const result = await call("POST", `/api/v1/${kind}`, input);
      return result.json;
    },
    async documentPut(input) {
      const kind = toolSegment(input.path);
      const result = await call("PUT", `/api/v1/${kind}`, {
        path: input.path,
        document: input.document,
        ...(input.expectedHash != null ? { expectedHash: input.expectedHash } : { force: true }),
      });
      return result.json;
    },
    async documentCheck(filePath) {
      const kind = toolSegment(filePath);
      const result = await call("GET", `/api/v1/${kind}/check?path=${encodeURIComponent(filePath)}`);
      return result.json;
    },
    async documentCsv(filePath) {
      const kind = toolSegment(filePath);
      const result = await call("GET", `/api/v1/${kind}/csv?path=${encodeURIComponent(filePath)}`);
      return { path: filePath, csv: result.bytes.toString("utf8") };
    },
    async documentImport(input) {
      const kind = toolSegment(input.path);
      const result = await call("POST", `/api/v1/${kind}/import`, input);
      return result.json;
    },
    async documentTemplates(kind) {
      const result = await call("GET", `/api/v1/${kind}/templates`);
      return result.json;
    },
    async site(filePath) {
      toolSegment(filePath, "sites");
      const result = await call("GET", `/api/v1/sites/overview?path=${encodeURIComponent(filePath)}`);
      return result.json;
    },
    async siteLink(input) {
      toolSegment(input.path, "sites");
      const result = await call("POST", "/api/v1/sites/link", input);
      return result.json;
    },
    async siteExport(input) {
      toolSegment(input.path, "sites");
      const query = new URLSearchParams({ path: input.path, format: input.format, originals: input.originals ? "1" : "0", data: input.data ? "1" : "0" });
      const result = await call("GET", `/api/v1/sites/export?${query.toString()}`);
      return { format: input.format, bytes: result.bytes, problems: Number(result.headers.get("x-nerdgram-problems")) || 0 };
    },
    async rackElevation(input) {
      toolSegment(input.path, "racks");
      const query = new URLSearchParams({ path: input.path });
      for (const key of ["face", "row", "rack", "background"] as const) {
        const value = input[key];
        if (value != null) query.set(key, value);
      }
      const result = await call("GET", `/api/v1/racks/elevation?${query.toString()}`);
      return result.bytes.toString("utf8");
    },
    async cableTrace(input) {
      toolSegment(input.path, "cablemaps");
      const query = new URLSearchParams({ path: input.path, cable: input.cable });
      if (input.strand !== undefined) query.set("strand", String(input.strand));
      const result = await call("GET", `/api/v1/cablemaps/trace?${query.toString()}`);
      return result.json;
    },
    async ipPlanUsage(filePath) {
      toolSegment(filePath, "ipplans");
      const result = await call("GET", `/api/v1/ipplans/usage?path=${encodeURIComponent(filePath)}`);
      return result.json;
    },
    async ipPlanNextFree(input) {
      toolSegment(input.path, "ipplans");
      const query = new URLSearchParams({ path: input.path, block: input.block, length: String(input.length) });
      if (input.vrf) query.set("vrf", input.vrf);
      if (input.count != null) query.set("count", String(input.count));
      const result = await call("GET", `/api/v1/ipplans/next-free?${query.toString()}`);
      return result.json;
    },
    async ipPlanConfig(input) {
      toolSegment(input.path, "ipplans");
      const query = new URLSearchParams({ path: input.path, vendor: input.vendor });
      if (input.vrf !== undefined) query.set("vrf", input.vrf);
      if (input.includeDeprecated) query.set("includeDeprecated", "true");
      if (input.sections) query.set("sections", input.sections.join(","));
      const result = await call("GET", `/api/v1/ipplans/config?${query.toString()}`);
      return result.json;
    },
    async cableMapCheckNeighbors(input) {
      toolSegment(input.path, "cablemaps");
      const result = await call("POST", "/api/v1/cablemaps/check-neighbors", { path: input.path, output: input.output, localDevice: input.localDevice });
      return result.json;
    },
    async ipPlanCheckConfig(input) {
      toolSegment(input.path, "ipplans");
      const result = await call("POST", "/api/v1/ipplans/check-config", { path: input.path, config: input.config, format: input.format });
      return result.json;
    },
    async ipPlanRetag(input) {
      toolSegment(input.path, "ipplans");
      const result = await call("POST", "/api/v1/ipplans/retag", { path: input.path, changes: input.changes });
      return result.json;
    },
    async linkedIdUsage(kind, filePath) {
      const segment = kind === "cable" ? "cablemaps" : "circuits";
      toolSegment(filePath, segment);
      const result = await call("GET", `/api/v1/${segment}/usage?path=${encodeURIComponent(filePath)}`);
      return result.json;
    },
    async linkedIdRetag(kind, input) {
      const segment = kind === "cable" ? "cablemaps" : "circuits";
      toolSegment(input.path, segment);
      const result = await call("POST", `/api/v1/${segment}/retag`, { path: input.path, changes: input.changes });
      return result.json;
    },
    async deviceUsage(input) {
      toolSegment(input.path, "racks");
      const query = new URLSearchParams({ path: input.path });
      if (input.device) query.set("device", input.device);
      const result = await call("GET", `/api/v1/racks/usage?${query.toString()}`);
      return result.json;
    },
    async impact(items) {
      const query = new URLSearchParams(items.flatMap((item) => [["kind", item.kind], ["path", item.path], ["id", item.id]]));
      const result = await call("GET", `/api/v1/impact?${query.toString()}`);
      return result.json;
    },
    async impactRunbook(input) {
      toolSegment(input.path, "runbooks");
      const result = await call("POST", "/api/v1/impact/runbook", input);
      return result.json;
    },
    async freePorts(input) {
      toolSegment(input.path, "racks");
      const result = await call("GET", `/api/v1/racks/free-ports?${givenParams(input).toString()}`);
      return result.json;
    },
    async rackSpace(input) {
      toolSegment(input.path, "racks");
      const result = await call("GET", `/api/v1/racks/space?${givenParams(input).toString()}`);
      return result.json;
    },
    async portUsage(input) {
      toolSegment(input.path, "racks");
      const query = new URLSearchParams({ path: input.path });
      if (input.device) query.set("device", input.device);
      const result = await call("GET", `/api/v1/racks/ports?${query.toString()}`);
      return result.json;
    },
    async deviceRename(input) {
      toolSegment(input.path, "racks");
      const result = await call("POST", "/api/v1/racks/rename-devices", { path: input.path, changes: input.changes });
      return result.json;
    },
    async diagramTags(filePath) {
      const result = await call("GET", `/api/v1/diagrams/tags?path=${encodeURIComponent(filePath)}`);
      return result.json;
    },
    async diagramTagsUpdate(input) {
      const result = await call("PATCH", "/api/v1/diagrams/tags", {
        path: input.path,
        changes: input.changes,
        ...(input.expectedHash ? { expectedHash: input.expectedHash } : {}),
      });
      return result.json;
    },
    async diagramInspect(input) {
      const query = new URLSearchParams({ path: input.path, ref: input.ref });
      const result = await call("GET", `/api/v1/diagrams/inspect?${query.toString()}`);
      return result.json;
    },
    async diagramLink(input) {
      const result = await call("POST", "/api/v1/diagrams/links", {
        path: input.path,
        document: input.document,
        ...(input.expectedHash ? { expectedHash: input.expectedHash } : {}),
      });
      return result.json;
    },
    async diagramUnlink(input) {
      const result = await call("DELETE", "/api/v1/diagrams/links", {
        path: input.path,
        document: input.document,
        ...(input.expectedHash ? { expectedHash: input.expectedHash } : {}),
      });
      return result.json;
    },
    async diagramPaths() {
      const result = await call("GET", "/api/v1/diagrams?path=");
      const body = result.json as { folders?: TreeNode[]; files?: TreeNode[] };
      const paths: string[] = [];
      walk(body.files, paths);
      walk(body.folders, paths);
      return paths;
    },
  };
}

/** Read vs read-write from GET /api/v1/whoami. This does not call a write route. */
export async function probeTokenScope(base: string, token: string): Promise<"read" | "read-write"> {
  const root = trimTrailingSlashes(base);
  let response: Response;
  try {
    response = await localFetch(`${root}/api/v1/whoami`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      redirect: "error",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw httpFail(503, `Could not reach ${root}. ${message}`, "unreachable");
  }
  const json = (await response.json().catch(() => undefined)) as { scope?: unknown; error?: unknown; code?: unknown } | undefined;
  if (response.status === 401) throw httpFail(401, "Unauthorized", "unauthorized");
  if (!response.ok) {
    const message = typeof json?.error === "string" ? json.error : `Request failed (${response.status})`;
    const code = typeof json?.code === "string" ? json.code : "invalid";
    throw httpFail(response.status, message, code);
  }
  if (json?.scope === "read" || json?.scope === "read-write") return json.scope;
  throw httpFail(500, "The token scope was not returned.", "invalid");
}
