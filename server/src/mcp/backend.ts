import type { RenderFormat } from "../renderDiagram.js";
import type { ArchiveFormat } from "../sites/archive.js";
import type { ToolKind } from "../toolKinds.js";

export type GenerateArgs = {
  path: string;
  data: string;
  format: string;
  view?: string;
  includeDown?: boolean;
  vlan?: number;
  direction?: string;
  groupBy?: string;
  localDevice?: string;
  lensTags?: boolean;
  hosts?: string;
  title?: string;
  edgesText?: string;
  storeData?: boolean;
};

export type RefreshArgs = {
  path: string;
  data?: string;
  edgesText?: string;
};

export type RenderArgs = {
  path?: string;
  source?: string;
  format: RenderFormat;
  background?: string;
  /** physical, switching, routing, wan, or everything. */
  lens?: string;
  /** l1, l2, l3, circuits, vlan:<id>, vrf:<name>, site:<name>, or subnet:<prefix>. */
  view?: string;
};

export type DocumentListArgs = { kind: ToolKind; q?: string; folder?: string; limit?: number; cursor?: string };

export type DocumentCreateArgs = { path: string; document?: unknown; template?: string; name?: string };

export type DocumentImportArgs = { path: string; text: string; name?: string; format?: string; overlapNote?: string; force?: boolean };

export type RackElevationArgs = { path: string; face?: string; row?: string; rack?: string; background?: string };

export type SiteExportArgs = { path: string; format: ArchiveFormat; originals: boolean; data: boolean };

export type RenderPayload = { format: "svg"; svg: string } | { format: "png"; png: Buffer };

/**
 * The operations behind the MCP tools. The HTTP server calls the same
 * services as `/api/v1`. The stdio proxy calls `/api/v1` and nothing else.
 */
/** One thing that is out of service: a kind, the document that holds it, and its name or row id. */
export type ImpactItem = { kind: string; path: string; id: string };

export type RackSpaceArgs = {
  path: string;
  height: number;
  face?: string;
  fullDepth?: boolean;
  power?: number;
  weight?: number;
  supplies?: number;
  row?: string;
  rack?: string;
};

export type McpBackend = {
  list(path: string, page?: { limit?: number; cursor?: string }): Promise<unknown>;
  search(input: { q: string; names?: boolean; contents?: boolean; regex?: boolean; limit?: number; cursor?: string }): Promise<unknown>;
  /** Every document that holds a value, as `GET /api/v1/find` returns it. */
  find(input: { q: string; kinds?: string[] }): Promise<unknown>;
  get(path: string, options?: { bakeLabels?: boolean }): Promise<unknown>;
  exportFolder(path: string): Promise<unknown>;
  lint(input: { path?: string; source?: string }): Promise<unknown>;
  render(input: RenderArgs): Promise<RenderPayload>;
  history(path: string, page?: { limit?: number; cursor?: string }): Promise<unknown>;
  diff(input: { path: string; from: string; to: string }): Promise<unknown>;
  create(input: { path: string; content: string }): Promise<unknown>;
  put(input: { path: string; content: string; expectedHash?: string }): Promise<unknown>;
  mkdir(path: string): Promise<unknown>;
  rename(input: { from: string; to: string; updateLinks?: boolean }): Promise<unknown>;
  move(input: { from: string; toFolder?: string; updateLinks?: boolean }): Promise<unknown>;
  duplicate(input: { path: string; copyData?: boolean; to?: string }): Promise<unknown>;
  trash(input: { path: string; deleteData?: boolean; confirmLinks?: boolean }): Promise<unknown>;
  generate(input: GenerateArgs): Promise<unknown>;
  upsert(input: GenerateArgs): Promise<unknown>;
  refresh(input: RefreshArgs): Promise<unknown>;
  replacePreview(input: unknown): Promise<unknown>;
  replaceApply(input: unknown): Promise<unknown>;
  baseline(input: { path: string; name?: string; note?: string; id?: string }): Promise<unknown>;
  diagramPaths(): Promise<string[]>;
  /** Tool documents: cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages. The kind comes from the path extension. */
  documents(input: DocumentListArgs): Promise<unknown>;
  documentGet(path: string): Promise<unknown>;
  documentCreate(input: DocumentCreateArgs): Promise<unknown>;
  /** No expectedHash replaces whatever is there, as nerdgram_put does for a diagram. */
  documentPut(input: { path: string; document: unknown; expectedHash?: string }): Promise<unknown>;
  documentCheck(path: string): Promise<unknown>;
  documentCsv(path: string): Promise<{ path: string; csv: string }>;
  documentImport(input: DocumentImportArgs): Promise<unknown>;
  documentTemplates(kind: ToolKind): Promise<unknown>;
  /** The site page of a site package. */
  site(path: string): Promise<unknown>;
  siteLink(input: { path: string; links?: unknown; suggested?: boolean }): Promise<unknown>;
  siteExport(input: SiteExportArgs): Promise<{ format: ArchiveFormat; bytes: Buffer; problems: number }>;
  rackElevation(input: RackElevationArgs): Promise<string>;
  cableTrace(input: { path: string; cable: string; strand?: number }): Promise<unknown>;
  ipPlanUsage(path: string): Promise<unknown>;
  ipPlanNextFree(input: { path: string; block: string; length: number; vrf?: string; count?: number }): Promise<unknown>;
  ipPlanConfig(input: { path: string; vendor: string; vrf?: string; includeDeprecated?: boolean; sections?: string[] }): Promise<unknown>;
  /** Compare configuration text with a plan. The text is not saved or logged. */
  cableMapCheckNeighbors(input: { path: string; output: string; localDevice?: string }): Promise<unknown>;
  ipPlanCheckConfig(input: { path: string; config: string; format?: string }): Promise<unknown>;
  ipPlanRetag(input: { path: string; changes: unknown }): Promise<unknown>;
  /** Where a cable map's Cable IDs or a circuit inventory's circuit IDs are used. */
  linkedIdUsage(kind: "cable" | "circuit", path: string): Promise<unknown>;
  linkedIdRetag(kind: "cable" | "circuit", input: { path: string; changes: unknown }): Promise<unknown>;
  /** A rack elevation's devices with the documents that use each. */
  deviceUsage(input: { path: string; device?: string }): Promise<unknown>;
  /** What depends on a device, cable, fiber cable, or circuit. */
  impact(items: ImpactItem[]): Promise<unknown>;
  impactRunbook(input: { path: string; items: ImpactItem[] }): Promise<unknown>;
  portUsage(input: { path: string; device?: string }): Promise<unknown>;
  /** Ports of a rack elevation that nothing uses. */
  freePorts(input: { path: string; device?: string; rack?: string; type?: string; speed?: string; poe?: string }): Promise<unknown>;
  /** Gaps of a rack elevation that hold a device. */
  rackSpace(input: RackSpaceArgs): Promise<unknown>;
  deviceRename(input: { path: string; changes: unknown }): Promise<unknown>;
  /** Every node and link of a diagram with its tags, and the documents it links. */
  diagramTags(path: string): Promise<unknown>;
  diagramTagsUpdate(input: { path: string; changes: unknown; expectedHash?: string }): Promise<unknown>;
  /** What the editor's inspector shows for one node or link. */
  diagramInspect(input: { path: string; ref: string }): Promise<unknown>;
  diagramLink(input: { path: string; document: string; expectedHash?: string }): Promise<unknown>;
  diagramUnlink(input: { path: string; document: string; expectedHash?: string }): Promise<unknown>;
};
