import { CONFIG_FORMATS } from "./configText.js";
import { createRequire } from "node:module";
import { jsonSuccess, REQUEST_EXAMPLES, RESPONSE_SCHEMAS, SHARED_SCHEMAS } from "./openapiShapes.js";
import { graphOpenApiSchemas, networkOpenApiSchemas } from "./publishedSchemas.js";
import { loadedTranslatorIds } from "./translators/registry.js";
import { loadedExporterIds } from "./exporters/registry.js";
import { REVISION_RETENTION } from "./storage.js";
import { CABLE_IMPORT_FORMAT_TEXT, CABLE_IMPORT_FORMATS, toolKindExtension, type ToolKind } from "./toolKinds.js";

const require = createRequire(import.meta.url);
const serverPackage = require("../package.json") as { version: string };

export type V1Method = "get" | "post" | "put" | "patch" | "delete";
export type V1Scope = "public" | "read" | "write";

export type V1Route = {
  method: V1Method;
  /** Path on the `/api/v1` router. */
  path: string;
  scope: V1Scope;
  operationId: string;
  summary: string;
  tag: string;
};

type ToolRouteKind = {
  kind: ToolKind;
  tag: string;
  /** Singular for summaries: "cable map". */
  one: string;
  /** Operation id stems: CableMap and CableMaps. */
  op: string;
  ops: string;
};

const TOOL_ROUTE_KINDS: readonly ToolRouteKind[] = [
  { kind: "cablemaps", tag: "Cable maps", one: "cable map", op: "CableMap", ops: "CableMaps" },
  { kind: "circuits", tag: "Circuit inventories", one: "circuit inventory", op: "CircuitInventory", ops: "CircuitInventories" },
  { kind: "runbooks", tag: "Change runbooks", one: "change runbook", op: "Runbook", ops: "Runbooks" },
  { kind: "racks", tag: "Rack elevations", one: "rack elevation", op: "RackElevation", ops: "RackElevations" },
  { kind: "ipplans", tag: "IP and VLAN plans", one: "IP and VLAN plan", op: "IpPlan", ops: "IpPlans" },
  { kind: "sites", tag: "Site packages", one: "site package", op: "Site", ops: "Sites" },
];

/** A site package is links to other documents, so there is no table to import and no template to start from. */
const NO_IMPORT_OR_TEMPLATES: ReadonlySet<ToolKind> = new Set(["sites"]);

export type ToolAction = "list" | "get" | "create" | "update" | "delete" | "check" | "csv" | "import" | "templates";

/** operationId to the tool kind and action it serves. Handlers and request shapes look up these. */
export const TOOL_OPERATIONS: Readonly<Record<string, { kind: ToolKind; action: ToolAction }>> = Object.fromEntries(
  TOOL_ROUTE_KINDS.flatMap((item) => [
    [`list${item.ops}`, { kind: item.kind, action: "list" }],
    [`get${item.op}`, { kind: item.kind, action: "get" }],
    [`create${item.op}`, { kind: item.kind, action: "create" }],
    [`update${item.op}`, { kind: item.kind, action: "update" }],
    [`delete${item.op}`, { kind: item.kind, action: "delete" }],
    [`check${item.op}`, { kind: item.kind, action: "check" }],
    [`export${item.op}Csv`, { kind: item.kind, action: "csv" }],
    ...(NO_IMPORT_OR_TEMPLATES.has(item.kind)
      ? []
      : ([
          [`import${item.op}`, { kind: item.kind, action: "import" }],
          [`list${item.op}Templates`, { kind: item.kind, action: "templates" }],
        ] as const)),
  ]),
);

function toolRoutes(item: ToolRouteKind): V1Route[] {
  const base = `/${item.kind}`;
  const { tag, one } = item;
  const aOne = `${/^[aeiouAEIOU]|^IP\b/.test(one) ? "an" : "a"} ${one}`;
  const fromTemplate = !NO_IMPORT_OR_TEMPLATES.has(item.kind);
  const routes: V1Route[] = [
    { method: "get", path: base, scope: "read", operationId: `list${item.ops}`, summary: `List every ${one} with its counts and search fields. q filters, folder keeps one folder and its subfolders.`, tag },
    { method: "get", path: `${base}/content`, scope: "read", operationId: `get${item.op}`, summary: `Read one ${one}: path, hash, and the normalized document.`, tag },
    { method: "post", path: base, scope: "write", operationId: `create${item.op}`, summary: `Create ${aOne} from a document${fromTemplate ? " or a template id" : ""}. Fails if the path already exists.`, tag },
    { method: "put", path: base, scope: "write", operationId: `update${item.op}`, summary: `Create or replace ${aOne}. Replacing needs expectedHash or force.`, tag },
    { method: "delete", path: base, scope: "write", operationId: `delete${item.op}`, summary: `Move ${aOne} to the trash.`, tag },
    { method: "get", path: `${base}/check`, scope: "read", operationId: `check${item.op}`, summary: `The warnings the ${one} editor shows.`, tag },
    { method: "get", path: `${base}/csv`, scope: "read", operationId: `export${item.op}Csv`, summary: `The ${one} as the editor's CSV export.`, tag },
    { method: "post", path: `${base}/import`, scope: "write", operationId: `import${item.op}`, summary: `Create ${aOne} from CSV or tab-separated text with the editor's importer.`, tag },
    { method: "get", path: `${base}/templates`, scope: "read", operationId: `list${item.op}Templates`, summary: `Built-in and saved ${one} templates. Pass an id as template to create.`, tag },
  ];
  return fromTemplate ? routes : routes.filter((route) => route.operationId in TOOL_OPERATIONS);
}

const TOOL_EXTRA_ROUTES: readonly V1Route[] = [
  {
    method: "get",
    path: "/cablemaps/trace",
    scope: "read",
    operationId: "traceCableMap",
    summary: "Follow one cable or port through the patch panels in a cable map, or one fiber strand through its splices.",
    tag: "Cable maps",
  },
  {
    method: "get",
    path: "/racks/elevation",
    scope: "read",
    operationId: "getRackElevationSvg",
    summary: "The rack elevation picture as SVG.",
    tag: "Rack elevations",
  },
  {
    method: "get",
    path: "/racks/usage",
    scope: "read",
    operationId: "getRackDeviceUsage",
    summary: "Each named device in a rack elevation, with the diagrams and tool documents that use its name and where.",
    tag: "Rack elevations",
  },
  {
    method: "get",
    path: "/racks/ports",
    scope: "read",
    operationId: "getRackPortUsage",
    summary: "Each device port in a rack elevation, with the cable runs and circuits on it and any warnings.",
    tag: "Rack elevations",
  },
  {
    method: "get",
    path: "/racks/free-ports",
    scope: "read",
    operationId: "getRackFreePorts",
    summary: "Device ports in a rack elevation with no cable and no active circuit whose status is Free or blank.",
    tag: "Rack elevations",
  },
  {
    method: "get",
    path: "/racks/space",
    scope: "read",
    operationId: "getRackSpace",
    summary: "Gaps in a rack elevation that hold a device of a height, with the power, weight, and outlets left in each rack.",
    tag: "Rack elevations",
  },
  {
    method: "post",
    path: "/racks/rename-devices",
    scope: "write",
    operationId: "renameRackDevices",
    summary: "Rename devices in a rack elevation and in the documents that use them.",
    tag: "Rack elevations",
  },
  {
    method: "get",
    path: "/ipplans/usage",
    scope: "read",
    operationId: "getIpPlanUsage",
    summary: "The diagrams that link an IP and VLAN plan, and which of its VLANs and subnets they tag.",
    tag: "IP and VLAN plans",
  },
  {
    method: "get",
    path: "/ipplans/next-free",
    scope: "read",
    operationId: "getIpPlanNextFree",
    summary: "The lowest free prefixes of a size inside a block of an IP and VLAN plan, in one VRF.",
    tag: "IP and VLAN plans",
  },
  {
    method: "get",
    path: "/ipplans/config",
    scope: "read",
    operationId: "getIpPlanConfig",
    summary: "VLAN, gateway interface, and DHCP relay config snippets for IOS, EOS, or Junos from an IP and VLAN plan, with CHANGE_ME placeholders.",
    tag: "IP and VLAN plans",
  },
  {
    method: "post",
    path: "/ipplans/check-config",
    scope: "read",
    operationId: "checkIpPlanConfig",
    summary: "Compare device configuration text with an IP and VLAN plan. The text is not saved or logged.",
    tag: "IP and VLAN plans",
  },
  {
    method: "post",
    path: "/ipplans/retag",
    scope: "write",
    operationId: "retagIpPlanDiagrams",
    summary: "Rewrite VLAN and subnet tags in the diagrams that link a plan, after a VLAN ID or prefix changed. A change can also name rack elevations.",
    tag: "IP and VLAN plans",
  },
  {
    method: "get",
    path: "/sites/overview",
    scope: "read",
    operationId: "getSiteOverview",
    summary: "The site page of a site package: its documents, circuits, subnets, VLANs, upcoming changes, suggested documents, and missing links.",
    tag: "Site packages",
  },
  {
    method: "post",
    path: "/sites/link",
    scope: "write",
    operationId: "linkSiteDocuments",
    summary: "Link documents of a site package to each other, so that they check each other.",
    tag: "Site packages",
  },
  {
    method: "get",
    path: "/sites/export",
    scope: "read",
    operationId: "exportSite",
    summary: "Export a site package as a .zip or .tar.gz with copies that open without NerdGram.",
    tag: "Site packages",
  },
  {
    method: "get",
    path: "/cablemaps/usage",
    scope: "read",
    operationId: "getCableMapUsage",
    summary: "The diagrams that link a cable map, and which of its Cable IDs their elements tag.",
    tag: "Cable maps",
  },
  {
    method: "post",
    path: "/cablemaps/check-neighbors",
    scope: "read",
    operationId: "checkCableMapNeighbors",
    summary: "Compare CDP or LLDP neighbor output with a cable map. The text is not saved or logged.",
    tag: "Cable maps",
  },
  {
    method: "post",
    path: "/cablemaps/retag",
    scope: "write",
    operationId: "retagCableMapDiagrams",
    summary: "Rewrite cable tags in the diagrams that link a cable map, after a Cable ID changed.",
    tag: "Cable maps",
  },
  {
    method: "get",
    path: "/circuits/usage",
    scope: "read",
    operationId: "getCircuitInventoryUsage",
    summary: "The diagrams that link a circuit inventory, which of its circuit IDs their elements tag, and the cable runs and fiber strands that carry them.",
    tag: "Circuit inventories",
  },
  {
    method: "post",
    path: "/circuits/retag",
    scope: "write",
    operationId: "retagCircuitInventoryDiagrams",
    summary: "Rewrite circuit tags in the diagrams that link a circuit inventory, after a circuit ID changed. A change can also name cable maps.",
    tag: "Circuit inventories",
  },
];

/**
 * Source of truth for `/api/v1` routes and the OpenAPI document.
 * `mountAutomationApi` registers one handler per entry.
 */
export const V1_ROUTES: readonly V1Route[] = [
  {
    method: "get",
    path: "/openapi.json",
    scope: "public",
    operationId: "getOpenApi",
    summary: "OpenAPI document for this API.",
    tag: "Meta",
  },
  {
    method: "get",
    path: "/schema/network.json",
    scope: "public",
    operationId: "getNetworkSchema",
    summary: "JSON Schema for the network document. Same document as docs/schema/network.schema.json, with $id set from this request. No token.",
    tag: "Meta",
  },
  {
    method: "get",
    path: "/schema/graph.json",
    scope: "public",
    operationId: "getGraphSchema",
    summary: "JSON Schema for generic nodes, edges, and links. $id is set from this request. No token.",
    tag: "Meta",
  },
  {
    method: "get",
    path: "/whoami",
    scope: "read",
    operationId: "getWhoami",
    summary: "The current token name and scope. nerdgram mcp uses this to choose read or read-write tools. This route does not write.",
    tag: "Meta",
  },
  {
    method: "get",
    path: "/diagrams",
    scope: "read",
    operationId: "listDiagrams",
    summary: "List folders and diagrams in one folder.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/search",
    scope: "read",
    operationId: "searchDiagrams",
    summary: "Search diagram names and text.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/impact",
    scope: "read",
    operationId: "getImpact",
    summary: "What depends on a rack device, a PDU, a cable, a fiber cable, or a circuit: the power, devices, circuits, cabling, addresses, and documents affected. Repeat kind, path, and id for several, worked out as one outage.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/impact/runbook",
    scope: "write",
    operationId: "createImpactRunbook",
    summary: "Create a change runbook draft from what depends on one or more items. Fails if the path already exists.",
    tag: "Change runbooks",
  },
  {
    method: "get",
    path: "/find",
    scope: "read",
    operationId: "findValue",
    summary: "Find a value across the library: every diagram, cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, and site package that holds it, with the fields that match.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/diagrams/content",
    scope: "read",
    operationId: "getDiagram",
    summary: "Read one diagram's source and metadata. labels=bake writes its labels into the returned source.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/diagrams",
    scope: "write",
    operationId: "createDiagram",
    summary: "Create a diagram. Fails if the path already exists.",
    tag: "Diagrams",
  },
  {
    method: "put",
    path: "/diagrams",
    scope: "write",
    operationId: "updateDiagram",
    summary: "Create or overwrite a diagram.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/diagrams/rename",
    scope: "write",
    operationId: "renameDiagram",
    summary: "Rename a diagram, a tool document, or a folder and update click links.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/diagrams/move",
    scope: "write",
    operationId: "moveDiagram",
    summary: "Move a diagram, a tool document, or a folder, update click links, and move a sibling data file with it.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/diagrams/duplicate",
    scope: "write",
    operationId: "duplicateDiagram",
    summary: "Duplicate a diagram, a tool document, or a folder. Optional to names the copy. copyData is required when a sibling data file exists.",
    tag: "Diagrams",
  },
  {
    method: "delete",
    path: "/diagrams",
    scope: "write",
    operationId: "deleteDiagram",
    summary: "Move a diagram, a tool document, or a folder to the trash. deleteData chooses whether a sibling data file goes too. A file another diagram still uses is kept, and the response names that diagram.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/diagrams/tags",
    scope: "read",
    operationId: "getDiagramTags",
    summary: "Every node and link of a diagram with its tags, and the IP plans, cable maps, circuit inventories, and rack elevations it links.",
    tag: "Diagrams",
  },
  {
    method: "patch",
    path: "/diagrams/tags",
    scope: "write",
    operationId: "updateDiagramTags",
    summary: "Add or remove tags on nodes and links, with the same edits as the editor's inspector chips.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/diagrams/inspect",
    scope: "read",
    operationId: "inspectDiagramElement",
    summary: "What the editor's inspector shows for one node or link: its tags, and what each linked document says about them.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/diagrams/links",
    scope: "write",
    operationId: "linkDiagramDocument",
    summary: "Link an IP and VLAN plan, cable map, circuit inventory, or rack elevation to a diagram, and turn layers on.",
    tag: "Diagrams",
  },
  {
    method: "delete",
    path: "/diagrams/links",
    scope: "write",
    operationId: "unlinkDiagramDocument",
    summary: "Unlink a document from a diagram. Its tags stay. The last document of a kind also turns that kind's labels off.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/folders",
    scope: "read",
    operationId: "listFolders",
    summary: "List folders in one workspace folder. Omit limit and cursor for the full list.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/folders",
    scope: "write",
    operationId: "createFolder",
    summary: "Create a folder. 409 when that folder already exists.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/export",
    scope: "read",
    operationId: "exportDiagrams",
    summary: "Read every diagram under a folder.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/exporters",
    scope: "read",
    operationId: "listExporters",
    summary: "List installed design exporters. Each entry has an id, a display name, an extension, a MIME type, and a description.",
    tag: "Exporters",
  },
  {
    method: "post",
    path: "/export/:target",
    scope: "read",
    operationId: "exportTarget",
    summary:
      "Write a design-export file from canonical network JSON. target is an exporter id. The body is the document, or input, or a workspace path. Credentials in the result are placeholders. Nothing is contacted.",
    tag: "Exporters",
  },
  {
    method: "get",
    path: "/link-repairs",
    scope: "read",
    operationId: "previewLinkRepairs",
    summary: "Preview click-link repairs after a diagram was renamed outside the app. Nothing is written.",
    tag: "Diagrams",
  },
  {
    method: "post",
    path: "/link-repairs",
    scope: "write",
    operationId: "applyLinkRepairs",
    summary: "Preview or apply click-link repairs. dryRun defaults to true, so nothing is written until confirm is true and dryRun is false.",
    tag: "Diagrams",
  },
  {
    method: "get",
    path: "/lint",
    scope: "read",
    operationId: "lintWorkspace",
    summary: "Lint one saved diagram or tool document, or the whole library when path is omitted. A file that cannot be read is listed under unreadable, and the others are still checked.",
    tag: "Lint",
  },
  {
    method: "post",
    path: "/lint",
    scope: "read",
    operationId: "lintSource",
    summary: "Lint Mermaid source that is not necessarily saved.",
    tag: "Lint",
  },
  {
    method: "get",
    path: "/render",
    scope: "read",
    operationId: "renderSavedDiagram",
    summary: "Render a saved diagram to SVG or PNG, whole or as one lens or view.",
    tag: "Render",
  },
  {
    method: "post",
    path: "/render",
    scope: "read",
    operationId: "renderDiagram",
    summary: "Render a saved diagram or posted Mermaid source to SVG or PNG, whole or as one lens or view.",
    tag: "Render",
  },
  {
    method: "post",
    path: "/generate/preview",
    scope: "read",
    operationId: "previewGenerate",
    summary: "Preview a diagram generated from CSV, JSON, Cisco CDP, LLDP, or network JSON. Nothing is written.",
    tag: "Generate",
  },
  {
    method: "post",
    path: "/generate",
    scope: "write",
    operationId: "generateDiagram",
    summary: "Create a diagram from CSV, JSON, Cisco CDP, LLDP, or network JSON and store the data file beside it. 409 when the path already exists.",
    tag: "Generate",
  },
  {
    method: "post",
    path: "/generate/upsert",
    scope: "write",
    operationId: "upsertDiagram",
    summary:
      "Create a generated diagram, or update its generated block and sibling data file when that path already exists. Text outside the generated markers stays. 409 when the file was not generated from data.",
    tag: "Generate",
  },
  {
    method: "post",
    path: "/generate/refresh",
    scope: "write",
    operationId: "refreshDiagram",
    summary: "Refresh the generated block of a diagram from its data file.",
    tag: "Generate",
  },
  {
    method: "get",
    path: "/translators",
    scope: "read",
    operationId: "listTranslators",
    summary: "List installed translators. Each entry has an id, a display name, a format hint, and a placeholder.",
    tag: "Translators",
  },
  {
    method: "post",
    path: "/convert/:source",
    scope: "read",
    operationId: "convertSource",
    summary:
      "Convert a saved export to canonical network JSON. source is a translator id. A read token can convert. path and view upsert the diagram and need a read-write token. The body is at most 4 MiB. Nothing is fetched from the source tool.",
    tag: "Translators",
  },
  {
    method: "get",
    path: "/history",
    scope: "read",
    operationId: "listHistory",
    summary: "List revisions for one diagram or tool document, including baseline name and note.",
    tag: "History",
  },
  {
    method: "get",
    path: "/history/diff",
    scope: "read",
    operationId: "diffHistory",
    summary: "Diff two revisions, or a revision and the current file, for a diagram or a tool document. Does not modify the file.",
    tag: "History",
  },
  {
    method: "post",
    path: "/history/baseline",
    scope: "write",
    operationId: "createBaseline",
    summary: "Name a revision, or save the current diagram or tool document as a named baseline.",
    tag: "History",
  },
  {
    method: "patch",
    path: "/history/baseline",
    scope: "write",
    operationId: "updateBaseline",
    summary: "Rename a baseline or change its note.",
    tag: "History",
  },
  {
    method: "delete",
    path: "/history/baseline",
    scope: "write",
    operationId: "deleteBaseline",
    summary: `Remove a baseline name. The revision stays, then the ${REVISION_RETENTION}-revision limit applies to it again.`,
    tag: "History",
  },
  {
    method: "post",
    path: "/replace/preview",
    scope: "read",
    operationId: "previewReplace",
    summary: "Preview a find and replace across diagrams. Nothing is written.",
    tag: "Replace",
  },
  {
    method: "post",
    path: "/replace/apply",
    scope: "write",
    operationId: "applyReplace",
    summary: "Apply a previewed find and replace. Each changed diagram is saved, so the previous text becomes a revision.",
    tag: "Replace",
  },
  {
    method: "post",
    path: "/replace/undo",
    scope: "write",
    operationId: "undoReplace",
    summary: "Undo one replace operation. Files edited since the replace are skipped.",
    tag: "Replace",
  },
  ...TOOL_ROUTE_KINDS.flatMap((item) => toolRoutes(item)),
  ...TOOL_EXTRA_ROUTES,
];

export function openApiPath(route: V1Route): string {
  return `/api/v1${route.path.replace(/:([A-Za-z0-9_]+)/g, "{$1}")}`;
}

const errorSchema = {
  type: "object",
  properties: {
    error: { type: "string" },
    code: { type: "string" },
    lock: {
      type: "object",
      description:
        "Present when code is locked. instanceName, hostname, acquiredAt, and heartbeatAt identify the holder. sameInstance is false when another NerdGram instance holds the diagram.",
      properties: {
        instanceId: { type: "string" },
        instanceName: { type: "string" },
        hostname: { type: "string" },
        acquiredAt: { type: "string" },
        heartbeatAt: { type: "string" },
        sameInstance: { type: "boolean" },
        staleAfterMs: { type: "number" },
      },
    },
  },
  required: ["error"],
};

const pathQuery = {
  name: "path",
  in: "query",
  required: false,
  schema: { type: "string" },
  description: "Workspace path relative to the data directory. Empty is the root.",
};

function jsonBody(
  description: string,
  properties: Record<string, unknown>,
  required: string[],
  examples?: Record<string, { summary: string; value: unknown }>,
  bodyRequired = true,
): Record<string, unknown> {
  const schema: Record<string, unknown> = { type: "object", description, properties };
  if (required.length > 0) schema.required = required;
  const media: Record<string, unknown> = { schema };
  if (examples) media.examples = examples;
  return {
    required: bodyRequired,
    content: {
      "application/json": media,
    },
  };
}

function operationBody(operationId: string): Record<string, unknown> | undefined {
  switch (operationId) {
    case "createDiagram":
      return jsonBody("Create a diagram. This route does not overwrite. force and expectedHash belong on PUT.", {
        path: { type: "string", description: "Workspace path ending in .mmd." },
        content: { type: "string" },
      }, ["path", "content"]);
    case "updateDiagram":
      return jsonBody("Diagram source.", {
        path: { type: "string", description: "Workspace path ending in .mmd." },
        content: { type: "string" },
        force: { type: "boolean", description: "Overwrite an existing file. Update accepts this." },
        expectedHash: { type: "string" },
        expectedMtimeMs: { type: "number" },
      }, ["path", "content"]);
    case "updateDiagramTags":
      return jsonBody("Tag edits. In each change, remove runs before add. A tag the element already carries is not added twice. A line left with no tags is removed.", {
        path: { type: "string", description: "Workspace path ending in .mmd." },
        changes: {
          type: "array",
          description: "At most 500. Each ref must be drawn by the diagram or already carry a tag line.",
          items: {
            type: "object",
            properties: {
              ref: { type: "string", description: "A node id, or a link as from>to or from>to#n (n counts links between that pair from 0)." },
              add: { type: "array", items: { type: "string" }, description: "Tags to add, such as l2, vlan:10, subnet:10.20.0.0/24, cable:B1-02, circuit:WAN-1, device:core-1, or site:hq." },
              remove: { type: "array", items: { type: "string" }, description: "Tags to take off, matched exactly." },
            },
            required: ["ref"],
          },
        },
        expectedHash: { type: "string", description: "Hash from the tags or content route. A mismatch is 409 conflict and nothing is written." },
      }, ["path", "changes"]);
    case "linkDiagramDocument":
    case "unlinkDiagramDocument":
      return jsonBody(
        operationId === "linkDiagramDocument"
          ? "Link a document. It must be in the library. The front matter list comes from the extension, and nerdgram.layers is turned on."
          : "Unlink a document. Unlinking a document the diagram does not link changes nothing. path and document may be query parameters instead, with no JSON body.",
        {
          path: { type: "string", description: "Diagram path ending in .mmd." },
          document: { type: "string", description: "Path ending in .ipplan.json, .cablemap.json, .circuits.json, or .racks.json." },
          expectedHash: { type: "string", description: "Hash from the tags or content route. A mismatch is 409 conflict and nothing is written." },
        },
        operationId === "linkDiagramDocument" ? ["path", "document"] : [],
        undefined,
        operationId === "linkDiagramDocument",
      );
    case "renameDiagram":
      return jsonBody("Rename.", {
        from: { type: "string" },
        to: { type: "string" },
        updateLinks: { type: "boolean", description: "Defaults to true. Rewrites click targets the way the editor does. A sibling data file moves with the diagram and nerdgram.source is updated." },
      }, ["from", "to"]);
    case "moveDiagram":
      return jsonBody("Move.", {
        from: { type: "string" },
        toFolder: { type: "string", description: "Empty moves to the workspace root." },
        updateLinks: { type: "boolean" },
      }, ["from"]);
    case "duplicateDiagram":
      return jsonBody("Duplicate. copyData is required when a CSV, JSON, network JSON, CDP, or LLDP file sits beside the diagram.", {
        path: { type: "string" },
        to: {
          type: "string",
          description: "Workspace path for the copy. Omit it and the name is Name (copy), then Name (copy 2). A path that already exists is 409 and nothing is written.",
        },
        copyData: {
          type: "boolean",
          description: "True copies the data file and points the duplicate at the copy. False shares the original file. Omit it and the call returns 409 with the file list when a sibling data file exists.",
        },
      }, ["path"]);
    case "deleteDiagram":
      return jsonBody("Optional when path is a query parameter. A DELETE with only ?path= needs no JSON body and no Content-Type.", {
        path: { type: "string" },
        confirmLinks: { type: "boolean", description: "Defaults to true. False returns 409 when other diagrams link here." },
        deleteData: {
          type: "boolean",
          description: "True moves a sibling data file to the trash with the diagram. False leaves that file in the workspace. Omit it and the call returns 409 with the file list when a sibling data file exists.",
        },
      }, [], undefined, false);
    case "createFolder":
      return jsonBody("Folder.", { path: { type: "string" } }, ["path"]);
    case "checkIpPlanConfig":
      return jsonBody("The plan and the configuration.", {
        path: { type: "string", description: "IP and VLAN plan path ending in .ipplan.json." },
        config: { type: "string", description: "The configuration as text, up to 5 MB." },
        format: { type: "string", enum: [...CONFIG_FORMATS], description: "Omit to detect it." },
      }, ["path", "config"]);
    case "checkCableMapNeighbors":
      return jsonBody("The cable map and the neighbor output.", {
        path: { type: "string", description: "Cable map path ending in .cablemap.json." },
        output: { type: "string", description: "CDP or LLDP neighbor detail as text, up to 5 MB. One protocol per request." },
        localDevice: { type: "string", description: "The device the output came from. Needed only when the text has no prompt that names it." },
      }, ["path", "output"]);
    case "lintSource":
      return jsonBody("Source to lint.", {
        source: { type: "string" },
        sourcePath: { type: "string" },
        diagramPaths: { type: "array", items: { type: "string" } },
        rules: { type: "object", additionalProperties: { type: "boolean" } },
      }, ["source"]);
    case "renderDiagram":
      return jsonBody("What to render. Send path or source.", {
        path: { type: "string" },
        source: { type: "string" },
        format: { type: "string", enum: ["svg", "png"] },
        background: { type: "string", description: "PNG page color as a hex color, such as #ffffff. Omit for the theme's own page color, the same as an editor export." },
        lens: { type: "string", enum: ["physical", "switching", "routing", "wan", "everything"], description: "Draw one lens: physical, switching, routing, wan, or everything. Dims the nodes and links outside it and draws only its labels, as the editor export does. Needs a flowchart with layers on." },
        view: { type: "string", description: "Draw one view: l1, l2, l3, circuits, vlan:<id>, vrf:<name>, site:<name>, or subnet:<prefix>. With lens, a finer view inside that lens. A view the diagram has nothing tagged for is a 400 that lists the views it has." },
      }, ["format"]);
    case "previewGenerate":
    case "generateDiagram":
    case "upsertDiagram":
      return jsonBody(
        "CSV, JSON, Cisco CDP, LLDP, or network JSON. When format is network, text is a JSON encoding of NetworkDocument. When format is json, text is GraphDocument. Network data also sends view. Upsert creates the diagram or updates the generated block.",
        {
          text: {
            type: "string",
            description:
              "The whole file as text. CSV, CDP, and LLDP are plain text. When format is network, this string is the JSON encoding of NetworkDocument. When format is json, this string is the JSON encoding of GraphDocument.",
          },
          networkDocument: {
            readOnly: true,
            description:
              "The network document encoded in text when format is network. Send that JSON in text. This field is the type of that document.",
            allOf: [{ $ref: "#/components/schemas/NetworkDocument" }],
          },
          graphDocument: {
            readOnly: true,
            description:
              "The generic nodes, edges, or links document encoded in text when format is json. Send that JSON in text. This field is the type of that document.",
            allOf: [{ $ref: "#/components/schemas/GraphDocument" }],
          },
          path: { type: "string", description: "Required for generate and upsert. Diagram path ending in .mmd." },
          format: { type: "string", enum: ["csv", "json", "cdp", "lldp", "network", "route", "arpmac"] },
          view: { type: "string", enum: ["l3", "l2", "layered"], description: "Required when format is network. l3 is subnets. l2 is VLANs, trunks, and LAGs. layered draws both and writes element tags. groupBy and vlan are not used with layered." },
          includeDown: { type: "boolean", description: "Network data. Include shutdown or down interfaces. Defaults to false." },
          vlan: { type: "integer", description: "Layer 2 network view. Draw only links that carry this VLAN id." },
          shape: {
            type: "string",
            enum: ["auto", "links", "nodes", "edges", "graph"],
            description: "CSV and generic JSON. links is one row per link, nodes one row per device, edges one row per connection, and graph is nodes plus edgesText. auto, the default, reads the headers.",
          },
          direction: { type: "string", enum: ["TD", "TB", "LR", "RL", "BT"] },
          mapping: { type: "object", description: "CSV and generic JSON. Column for each field, such as {\"source\":\"Local\",\"target\":\"Remote\"}. Omitted fields are matched from the headers." },
          grouping: { type: "boolean", description: "CSV and generic JSON. Put nodes in subgraphs by their mapped group column. Defaults to true." },
          groupBy: {
            type: "string",
            enum: ["platform", "capability", "vrf", "site", "role"],
            description:
              "Every group-by value. CDP and LLDP use platform (the default) or capability. Network Layer 3 uses vrf. Network Layer 2 uses site, role, or platform.",
          },
          localDevice: { type: "string", description: "Hostname when CDP, LLDP, or a routing table has no CLI prompt." },
          lensTags: { type: "boolean", description: "CDP and LLDP. Tag every device and link l1, and add l2 and l3 from the reported capabilities, so lenses work. Turns layers on. Refresh writes the tags again. Defaults to false." },
          hosts: {
            type: "string",
            enum: ["ports", "port-counts", "vlan-counts"],
            description: "Routing tables and ARP/MAC tables. Place hosts on switchports, or draw a count per port or per VLAN. ARP without a MAC table does not infer links.",
          },
          title: { type: "string", description: "Diagram title. Defaults to the file name." },
          description: { type: "string", description: "Diagram description. Defaults to Generated from the data file path." },
          edgesText: { type: "string", description: "Second file for shape graph: the edges table, as CSV or JSON text." },
          edgesFormat: { type: "string", enum: ["auto", "csv", "json"], description: "Format of edgesText. auto, the default, detects it." },
          edgesMapping: { type: "object", description: "Column for each edge field in edgesText, like mapping." },
          storeData: { type: "boolean", description: "Generate and upsert. Write the data file next to the diagram. Defaults to true." },
          dataName: { type: "string", description: "Generate and upsert. Workspace path for the stored data file. Defaults to the diagram name with the data extension. A taken name gets a number." },
          sourceFile: { type: "string", description: "File name recorded in nerdgram.source when the data is not stored. Defaults to a name for the format." },
          edgesFile: { type: "string", description: "Edges file name recorded in nerdgram.source when the data is not stored." },
          split: { type: "boolean", description: "Generate only. Write an overview plus one child diagram per name in the data's diagram column. A problem in that plan is 400 with errors. Defaults to false." },
          acceptProposal: { type: "boolean", description: "Generate with split. Accept the proposed split when the data has no diagram column and a device has 50 or more neighbors." },
          childName: { type: "string", description: "Generate with split and acceptProposal. Name of the proposed child diagram." },
        },
        ["text"],
      );
    case "applyLinkRepairs":
      return jsonBody("Link repair. Omit dryRun or set it true to preview. Writes require dryRun false and confirm true.", {
        dryRun: { type: "boolean", description: "Defaults to true. Nothing is written while this is true." },
        confirm: { type: "boolean", description: "Must be true, with dryRun false, before files change." },
        lockToken: { type: "string", description: "Editor lock token when a diagram being saved is open in this window." },
        choices: {
          type: "array",
          description: "from/to pairs the caller previewed. Omit to apply every unambiguous suggestion. Ambiguous matches are never chosen.",
          items: {
            type: "object",
            properties: { from: { type: "string" }, to: { type: "string" } },
            required: ["from", "to"],
          },
        },
      }, []);
    case "refreshDiagram":
      return jsonBody("Refresh.", {
        path: { type: "string" },
        text: {
          type: "string",
          description:
            "Replacement data. Omitted reads the file named in the front matter. When the file is network JSON, the string is a NetworkDocument. When it is generic JSON, the string is a GraphDocument.",
        },
        networkDocument: {
          readOnly: true,
          description: "The network document encoded in text when the stored format is network. Send that JSON in text.",
          allOf: [{ $ref: "#/components/schemas/NetworkDocument" }],
        },
        graphDocument: {
          readOnly: true,
          description: "The generic graph document encoded in text when the stored format is json. Send that JSON in text.",
          allOf: [{ $ref: "#/components/schemas/GraphDocument" }],
        },
        edgesText: { type: "string", description: "Replacement edges table for a graph diagram. Omitted reads the edges file named in the front matter." },
        diagramText: { type: "string", description: "Diagram source to refresh, such as unsaved editor text. Omitted reads the saved .mmd file." },
        save: { type: "boolean", description: "Write the refreshed diagram. Defaults to false." },
        writeData: { type: "boolean", description: "Also write text and edgesText over the stored data files. Defaults to false." },
      }, ["path"]);
    case "createBaseline":
      return jsonBody("Name a revision, or omit id to save the current diagram as a new named baseline. The diagram file is not modified.", {
        path: { type: "string" },
        id: { type: "string", description: "Revision id. Omit to snapshot the current saved diagram." },
        name: { type: "string" },
        note: { type: "string" },
      }, ["path", "name"]);
    case "updateBaseline":
      return jsonBody("Rename a baseline or replace its note. Send note as an empty string to clear it.", {
        path: { type: "string" },
        id: { type: "string" },
        name: { type: "string" },
        note: { type: "string" },
      }, ["path", "id"]);
    case "deleteBaseline":
      return jsonBody(`Remove the baseline name. The revision remains and is then subject to the ${REVISION_RETENTION}-revision limit.`, {
        path: { type: "string" },
        id: { type: "string" },
      }, ["path", "id"]);
    case "previewReplace":
      return jsonBody("Find and replace preview. Nothing is written. The default scope is every diagram. Body only; set includeFrontMatter to search the YAML header too.", {
        find: { type: "string" },
        replace: { type: "string" },
        matchCase: { type: "boolean" },
        wholeWord: { type: "boolean" },
        regex: { type: "boolean", description: "Replacement may use $1 and named groups." },
        includeFrontMatter: { type: "boolean", description: "Defaults to false. Front matter is skipped." },
        scope: {
          type: "object",
          properties: {
            folder: { type: "string" },
            recursive: { type: "boolean", description: "When folder is set, include subfolders. Defaults to true." },
            paths: { type: "array", items: { type: "string" }, description: "Selected diagrams. Hidden files, .meta, and trash are refused." },
          },
        },
      }, ["find", "replace"]);
    case "applyReplace":
      return jsonBody("Apply selected files from a preview. hash is the preview hash. skipMatchIds omits listed matches; unlisted matches in a selected file are still replaced. Locked files and files whose hash changed are skipped.", {
        find: { type: "string" },
        replace: { type: "string" },
        matchCase: { type: "boolean" },
        wholeWord: { type: "boolean" },
        regex: { type: "boolean" },
        includeFrontMatter: { type: "boolean" },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              hash: { type: "string" },
              skipMatchIds: { type: "array", items: { type: "string" } },
            },
            required: ["path", "hash"],
          },
        },
      }, ["find", "replace", "files"]);
    case "undoReplace":
      return jsonBody("Undo a replace operation id returned by apply. A file edited since the replace is skipped.", {
        id: { type: "string" },
      }, ["id"]);
    case "convertSource":
      return jsonBody(
        "The saved export, or a wrapper when path or view is set. A wrapper puts the export in input, or a JSON string in text. Query path and view also upsert a raw export body. The body is at most 4 MiB.",
        {
          input: { description: "The export object. Use this when path or view is set." },
          text: { type: "string", description: "The export as a JSON string. Use this with path and view." },
          path: { type: "string", description: "Diagram path ending in .mmd. Upserts the converted document. Needs a read-write token." },
          view: { type: "string", enum: ["l3", "l2", "layered"], description: "Required with path. l3 is subnets. l2 is VLANs, trunks, and LAGs. layered draws both and writes element tags." },
          includeDown: { type: "boolean" },
          vlan: { type: "integer" },
          groupBy: { type: "string", enum: ["platform", "capability", "vrf", "site", "role"] },
          direction: { type: "string", enum: ["TD", "TB", "LR", "RL", "BT"] },
          title: { type: "string" },
          storeData: { type: "boolean" },
          dataName: { type: "string" },
        },
        [],
      );
    case "exportTarget":
      return jsonBody(
        "The network document, or a wrapper. input is the document. path loads a workspace diagram or a .network.json file. mapping is optional rows or a mapping document. The body is at most 4 MiB.",
        {
          input: { description: "Canonical network document. Use this, or send the document as the body." },
          path: { type: "string", description: "Workspace path of a .mmd diagram or a .network.json file." },
          label: { type: "string", description: "Name used in the file. Defaults to the diagram stem, or nerdgram." },
          mapping: { description: "Optional mapping rows for this target, or a document keyed by exporter id." },
        },
        [],
      );
    case "retagIpPlanDiagrams":
      return jsonBody("Rewrite tags in every diagram that links this plan. With paths, also VLAN IDs on the ports of rack elevations. A locked document, or one that changed while the call ran, is skipped and listed.", {
        path: { type: "string", description: "IP and VLAN plan path ending in .ipplan.json." },
        changes: {
          type: "array",
          description: "Each change is a VLAN ID (kind vlan, from and to are integers) or a subnet (kind subnet, from and to are prefixes).",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["vlan", "subnet"] },
              from: { oneOf: [{ type: "integer" }, { type: "string" }] },
              to: { oneOf: [{ type: "integer" }, { type: "string" }] },
              paths: retagPathsField("Name a rack elevation the plan links to change a VLAN ID on its ports too."),
            },
            required: ["kind", "from", "to"],
          },
        },
      }, ["path", "changes"]);
    case "retagCableMapDiagrams":
    case "retagCircuitInventoryDiagrams": {
      const cable = operationId === "retagCableMapDiagrams";
      const one = cable ? "cable map" : "circuit inventory";
      const id = cable ? "Cable ID" : "circuit ID";
      return jsonBody(`Rewrite tags in every diagram that links this ${one}.${cable ? "" : " With paths, also circuit IDs in cable maps."} The old ID matches with case ignored. A locked document, or one that changed while the call ran, is skipped and listed.`, {
        path: { type: "string", description: cable ? "Cable map path ending in .cablemap.json." : "Circuit inventory path ending in .circuits.json." },
        changes: {
          type: "array",
          description: `Each change is an old and a new ${id}. At most 500.`,
          items: {
            type: "object",
            properties: {
              from: { type: "string", description: `The ${id} the diagrams use now.` },
              to: { type: "string", description: `The new ${id}.` },
              paths: retagPathsField(cable ? "" : "Name a cable map to change the ID on its cable runs and fiber strands too."),
            },
            required: ["from", "to"],
          },
        },
      }, ["path", "changes"]);
    }
    case "linkSiteDocuments":
      return jsonBody("Send links or suggested. A locked document, one that changed while the call ran, and one that cannot be saved are skipped and listed with the reason. The site package itself is not changed.", {
        path: { type: "string", description: "Site package path ending in .site.json." },
        links: {
          type: "array",
          description: "Pairs from unlinked in the site overview. Each link is saved in the from document. At most 500.",
          items: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"] },
        },
        suggested: { type: "boolean", description: "Make every missing link whose suggested is true." },
      }, ["path"]);
    case "renameRackDevices":
      return jsonBody("Rename devices in the rack elevation, then in each document that uses them. A locked document, or one that changed while the call ran, is skipped and listed. When the rack elevation cannot be saved, nothing is changed.", {
        path: { type: "string", description: "Rack elevation path ending in .racks.json." },
        changes: {
          type: "array",
          description: "Each change is one device. At most 500. All of them read the old names, so two devices can swap names.",
          items: {
            type: "object",
            properties: {
              from: { type: "string", description: "The device's name now. Case is ignored." },
              to: { type: "string", description: "The new name." },
              rack: { type: "string", description: "The device's rack. Needed when more than one rack holds a device with this name." },
              paths: {
                type: "array",
                items: { type: "string" },
                description: "Change only these documents. Include the rack elevation's own path to rename the device row. Omit it to change the rack elevation and every document the usage route marks suggested.",
              },
            },
            required: ["from", "to"],
          },
        },
      }, ["path", "changes"]);
    default:
      return toolOperationBody(operationId);
  }
}

function retagPathsField(more: string): Record<string, unknown> {
  return {
    type: "array",
    items: { type: "string" },
    description: `Change only these documents.${more ? ` ${more}` : ""} Omit it to change every linked diagram and nothing else.`,
  };
}

function toolPathField(kind: ToolKind): Record<string, unknown> {
  return { type: "string", description: `Workspace path ending in ${toolKindExtension(kind)}.` };
}

const TOOL_DOCUMENT_FIELD = {
  type: "object",
  additionalProperties: true,
  description: "The document JSON, the same shape the editor saves. GET the content route for an example. Unknown fields are dropped and missing fields get their defaults.",
};

function toolOperationBody(operationId: string): Record<string, unknown> | undefined {
  const tool = TOOL_OPERATIONS[operationId];
  if (!tool) return undefined;
  const pathField = toolPathField(tool.kind);
  const overlap = tool.kind === "ipplans" ? " An unapproved subnet overlap is 400 with code overlap and the overlapping prefixes." : "";
  switch (tool.action) {
    case "create":
      if (NO_IMPORT_OR_TEMPLATES.has(tool.kind)) {
        return jsonBody("The file is not overwritten. Without document the new file is empty.", {
          path: pathField,
          document: TOOL_DOCUMENT_FIELD,
          name: { type: "string", description: "Document name. Defaults to the file name without its extension." },
        }, ["path"]);
      }
      return jsonBody(`Send document, or template with a template id. The file is not overwritten.${overlap}`, {
        path: pathField,
        document: TOOL_DOCUMENT_FIELD,
        template: { type: "string", description: "Built-in or saved template id from the templates route. The copy is named after the file unless name is set." },
        name: { type: "string", description: "Document name. Defaults to the file name without its extension when template is used." },
      }, ["path"]);
    case "update":
      return jsonBody(`Replacing an existing file needs expectedHash from the content route, or force. A hash that does not match is 409 conflict. An existing file with neither is 409 exists. The previous file is kept as a revision.${overlap}`, {
        path: pathField,
        document: TOOL_DOCUMENT_FIELD,
        expectedHash: { type: "string" },
        force: { type: "boolean", description: "Replace whatever is there. The previous file goes to the trash and is kept as a revision." },
      }, ["path", "document"]);
    case "delete":
      return jsonBody("Optional when path is a query parameter.", { path: pathField }, [], undefined, false);
    case "import": {
      const fields: Record<string, unknown> = {
        path: pathField,
        text: { type: "string", description: "CSV or tab-separated text with a header row, as the editor's Import reads it. At most 8 MB." },
        name: { type: "string", description: "Document name. Defaults to the file name without its extension." },
        force: { type: "boolean", description: "Replace an existing file. Without it an existing path is 409 exists." },
      };
      if (tool.kind === "cablemaps") {
        fields.format = { type: "string", enum: [...CABLE_IMPORT_FORMATS], description: CABLE_IMPORT_FORMAT_TEXT };
      }
      if (tool.kind === "ipplans") {
        fields.overlapNote = { type: "string", description: "Approve every overlap in the imported subnets with this note. Without it an overlap is 400 overlap." };
      }
      return jsonBody(`Build the document with the editor's importer and create it.${overlap}`, fields, ["path", "text"]);
    }
    default:
      return undefined;
  }
}

function toolOperationParameters(operationId: string): Record<string, unknown>[] {
  const tool = TOOL_OPERATIONS[operationId];
  if (!tool) return [];
  const pathParam = { ...pathQuery, required: true, description: `Workspace path ending in ${toolKindExtension(tool.kind)}.` };
  switch (tool.action) {
    case "list":
      return [
        { name: "q", in: "query", required: false, schema: { type: "string" }, description: "Keep documents whose path, name, tags, or listed values contain this text. Case is ignored." },
        { name: "folder", in: "query", required: false, schema: { type: "string" }, description: "Keep documents in this folder and its subfolders. Empty is every folder." },
        ...pageQuery,
      ];
    case "get":
    case "check":
    case "csv":
      return [pathParam];
    case "delete":
      return [{ ...pathParam, required: false, description: "Path, if not sent in the JSON body." }];
    case "templates":
      return [...pageQuery];
    default:
      return [];
  }
}

const limitQuery = {
  name: "limit",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 1, maximum: 500 },
  description: "Optional page size, from 1 to 500. Omit limit and cursor for the full list, unchanged.",
};
const cursorQuery = {
  name: "cursor",
  in: "query",
  required: false,
  schema: { type: "string" },
  description: "Optional opaque cursor from nextCursor. Requires limit. An unknown cursor is 400.",
};
const pageQuery = [limitQuery, cursorQuery];

function operationParameters(operationId: string): Record<string, unknown>[] {
  switch (operationId) {
    case "listDiagrams":
      return [pathQuery, ...pageQuery];
    case "listFolders":
      return [pathQuery, ...pageQuery];
    case "exportDiagrams":
    case "lintWorkspace":
      return [pathQuery];
    case "getDiagram":
      return [
        { ...pathQuery, required: true },
        {
          name: "labels",
          in: "query",
          required: false,
          schema: { type: "string", enum: ["bake"] },
          description: "bake returns content with the diagram's IP, cable, and circuit labels written in and the label settings removed. The file is not changed.",
        },
      ];
    case "searchDiagrams":
      return [
        { name: "q", in: "query", required: false, schema: { type: "string" }, description: "Search text. Omitted is an empty query." },
        { name: "names", in: "query", schema: { type: "string", enum: ["0", "1"] } },
        { name: "contents", in: "query", schema: { type: "string", enum: ["0", "1"] } },
        { name: "regex", in: "query", schema: { type: "string", enum: ["0", "1"] } },
        ...pageQuery,
      ];
    case "findValue":
      return [
        {
          name: "q",
          in: "query",
          required: true,
          schema: { type: "string", maxLength: 200 },
          description: "The value: an address such as 10.20.30.5, a prefix such as 10.20.30.0/24, VLAN 30, a circuit ID, a serial number, a device name, or any text.",
        },
        {
          name: "kinds",
          in: "query",
          required: false,
          schema: { type: "string" },
          description: "Comma list of diagram, cablemap, circuits, runbook, racks, ipplan, and site. Omit for every kind.",
        },
      ];
    case "renderSavedDiagram":
      return [
        { ...pathQuery, required: true },
        { name: "format", in: "query", required: true, schema: { type: "string", enum: ["svg", "png"] } },
        { name: "background", in: "query", schema: { type: "string" }, description: "PNG page color as a hex color, such as #ffffff. Omit for the theme's own page color, the same as an editor export." },
        { name: "lens", in: "query", schema: { type: "string", enum: ["physical", "switching", "routing", "wan", "everything"] }, description: "Draw one lens: physical, switching, routing, wan, or everything. Dims the nodes and links outside it and draws only its labels, as the editor export does. Needs a flowchart with layers on." },
        { name: "view", in: "query", schema: { type: "string" }, description: "Draw one view: l1, l2, l3, circuits, vlan:<id>, vrf:<name>, site:<name>, or subnet:<prefix>. With lens, a finer view inside that lens. A view the diagram has nothing tagged for is a 400 that lists the views it has." },
      ];
    case "deleteDiagram":
      return [{ ...pathQuery, required: false, description: "Path, if not sent in the JSON body." }];
    case "unlinkDiagramDocument":
      return [
        { ...pathQuery, required: false, description: "Diagram path, if not sent in the JSON body." },
        { name: "document", in: "query", required: false, schema: { type: "string" }, description: "Document path, if not sent in the JSON body." },
      ];
    case "listHistory":
      return [{ ...pathQuery, required: true, description: "Diagram path ending in .mmd." }, ...pageQuery];
    case "listTranslators":
    case "listExporters":
      return [...pageQuery];
    case "convertSource": {
      const ids = loadedTranslatorIds();
      const schema: Record<string, unknown> = {
        type: "string",
        description: "Translator id. GET /api/v1/translators lists the installed ids.",
      };
      if (ids.length > 0) schema.enum = ids;
      return [{ name: "source", in: "path", required: true, schema }];
    }
    case "exportTarget": {
      const ids = loadedExporterIds();
      const schema: Record<string, unknown> = {
        type: "string",
        description: "Exporter id. GET /api/v1/exporters lists the installed ids.",
      };
      if (ids.length > 0) schema.enum = ids;
      return [{ name: "target", in: "path", required: true, schema }];
    }
    case "diffHistory":
      return [
        { ...pathQuery, required: true, description: "Diagram path ending in .mmd." },
        {
          name: "from",
          in: "query",
          required: true,
          schema: { type: "string" },
          description: "Revision id, baseline name, or current.",
        },
        {
          name: "to",
          in: "query",
          required: false,
          schema: { type: "string" },
          description: "Revision id, baseline name, or current. Omitted means current.",
        },
      ];
    case "traceCableMap":
      return [
        { ...pathQuery, required: true, description: "Cable map path ending in .cablemap.json." },
        { name: "cable", in: "query", required: true, schema: { type: "string" }, description: "A cable ID, run id, or text from one end, such as a panel and port. With strand, a fiber cable's name or row id." },
        { name: "strand", in: "query", required: false, schema: { type: "integer", minimum: 1 }, description: "Follow this strand of the fiber cable instead. Returns hops, splices, totalLoss, and lossCount in place of steps." },
      ];
    case "getRackElevationSvg":
      return [
        { ...pathQuery, required: true, description: "Rack elevation path ending in .racks.json." },
        { name: "face", in: "query", required: false, schema: { type: "string", enum: ["front", "rear", "both"] }, description: "Defaults to front." },
        { name: "row", in: "query", required: false, schema: { type: "string" }, description: "Only this row, by name." },
        { name: "rack", in: "query", required: false, schema: { type: "string" }, description: "Only this rack, by id." },
        { name: "background", in: "query", required: false, schema: { type: "string" }, description: "Hex color, such as #ffffff. Omit for a transparent page." },
      ];
    case "getDiagramTags":
      return [{ ...pathQuery, required: true, description: "Diagram path ending in .mmd." }];
    case "inspectDiagramElement":
      return [
        { ...pathQuery, required: true, description: "Diagram path ending in .mmd." },
        { name: "ref", in: "query", required: true, schema: { type: "string" }, description: "A node id, or a link as from>to or from>to#n." },
      ];
    case "getIpPlanUsage":
      return [{ ...pathQuery, required: true, description: "IP and VLAN plan path ending in .ipplan.json." }];
    case "getSiteOverview":
      return [{ ...pathQuery, required: true, description: "Site package path ending in .site.json." }];
    case "exportSite":
      return [
        { ...pathQuery, required: true, description: "Site package path ending in .site.json." },
        { name: "format", in: "query", required: false, schema: { type: "string", enum: ["zip", "tar.gz"] }, description: "Defaults to zip." },
        { name: "originals", in: "query", required: false, schema: { type: "string", enum: ["1", "0"] }, description: "Include the NerdGram files beside the copies. Defaults to 1." },
        { name: "data", in: "query", required: false, schema: { type: "string", enum: ["1", "0"] }, description: "Include the data files of generated diagrams. They can hold rows about other sites. Defaults to 0." },
      ];
    case "getCableMapUsage":
      return [{ ...pathQuery, required: true, description: "Cable map path ending in .cablemap.json." }];
    case "getCircuitInventoryUsage":
      return [{ ...pathQuery, required: true, description: "Circuit inventory path ending in .circuits.json." }];
    case "getRackDeviceUsage":
      return [
        { ...pathQuery, required: true, description: "Rack elevation path ending in .racks.json." },
        { name: "device", in: "query", required: false, schema: { type: "string" }, description: "Only devices with this name. Case is ignored." },
      ];
    case "getIpPlanNextFree":
      return [
        { ...pathQuery, required: true, description: "IP and VLAN plan path ending in .ipplan.json." },
        { name: "block", in: "query", required: true, schema: { type: "string" }, description: "Parent block in CIDR, such as 10.20.0.0/16." },
        { name: "length", in: "query", required: true, schema: { type: "string" }, description: "Prefix length of each new subnet, such as 24 or /24." },
        { name: "vrf", in: "query", required: false, schema: { type: "string" }, description: "VRF name. Omit for the global table." },
        { name: "count", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 64 }, description: "How many prefixes. Defaults to 1." },
      ];
    case "getIpPlanConfig":
      return [
        { ...pathQuery, required: true, description: "IP and VLAN plan path ending in .ipplan.json." },
        { name: "vendor", in: "query", required: true, schema: { type: "string", enum: ["ios", "eos", "junos"] }, description: "Cisco IOS or IOS XE, Arista EOS, or Juniper Junos." },
        { name: "vrf", in: "query", required: false, schema: { type: "string" }, description: "Keep one VRF. Blank keeps the global table. Omit for every VRF." },
        { name: "includeDeprecated", in: "query", required: false, schema: { type: "boolean" }, description: "Also write rows whose status is Deprecated. Defaults to false." },
        { name: "sections", in: "query", required: false, schema: { type: "string" }, description: "Comma-separated parts to write: vlans, interfaces, dhcp. Defaults to all three." },
      ];
    default:
      return toolOperationParameters(operationId);
  }
}

export function buildOpenApiSpec(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of V1_ROUTES) {
    const specPath = openApiPath(route);
    const item = paths[specPath] ?? {};
    const successSchema = RESPONSE_SCHEMAS[route.operationId] ?? { type: "object" };
    const tool = TOOL_OPERATIONS[route.operationId];
    const responses: Record<string, unknown> = {
      "200": tool?.action === "csv"
        ? { description: "CSV text, the same file the editor exports.", content: { "text/csv": { schema: { type: "string" } } } }
        : route.operationId === "getRackElevationSvg"
        ? { description: "SVG text.", content: { "image/svg+xml": { schema: { type: "string" } } } }
        : route.operationId === "exportSite"
        ? {
            description: "The archive. X-NerdGram-Problems is how many documents have no copy or were left out. manifest.json in the archive names them.",
            content: {
              "application/zip": { schema: { type: "string", format: "binary" } },
              "application/gzip": { schema: { type: "string", format: "binary" } },
            },
          }
        : route.operationId.startsWith("render")
        ? {
            description: "SVG or PNG bytes.",
            content: {
              "image/svg+xml": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
            },
          }
        : jsonSuccess(successSchema, route.operationId === "upsertDiagram" ? "Updated an existing generated diagram." : "Success."),
      "400": { description: "The request was rejected.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
    };
    if (route.operationId === "convertSource") {
      responses["201"] = jsonSuccess(successSchema, "Created the diagram from the converted document.");
      responses["403"] = {
        description: "A read token cannot upsert. Convert without path is allowed.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
      responses["404"] = {
        description: "Unknown translator id.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
      responses["413"] = {
        description: "The export is larger than 4 MiB.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
    }
    if (route.operationId === "exportTarget") {
      responses["404"] = {
        description: "Unknown exporter id.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
      responses["413"] = {
        description: "The network document is larger than 4 MiB, or it has too many devices or links.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
    }
    if (route.operationId === "upsertDiagram" || route.operationId === "generateDiagram" || route.operationId === "createDiagram" || route.operationId === "duplicateDiagram" || route.operationId === "createFolder" || route.operationId === "createBaseline") {
      responses["201"] = jsonSuccess(
        successSchema,
        route.operationId === "upsertDiagram" ? "Created the generated diagram." : "Created.",
      );
    }
    if (tool?.action === "create" || tool?.action === "import") {
      responses["201"] = jsonSuccess(successSchema, "Created.");
    }
    if (tool && (tool.action === "create" || tool.action === "update" || tool.action === "import")) {
      responses["409"] = {
        description: "exists when the path is taken, or conflict when expectedHash does not match the file.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
      responses["413"] = {
        description: "The document is larger than the editor allows.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
    }
    if (route.scope !== "public") {
      responses["401"] = { description: "Missing, unknown, or revoked token.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
    }
    if (route.scope === "write") {
      responses["403"] = { description: "The token is read-only.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
      responses["423"] = {
        description:
          "An editor lock is held. The body names the holding instance (instanceName, hostname, acquiredAt, heartbeatAt) when the lock has one.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      };
    }
    if (route.tag === "Render") {
      responses["429"] = { description: "Render rate limit.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
    }
    const errorJson = { description: "", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
    if (!responses["404"] && route.method === "get") {
      responses["404"] = { ...errorJson, description: "The path was not found." };
    }
    if (route.method !== "get" && !responses["415"]) {
      responses["415"] = { ...errorJson, description: "Content-Type must be application/json." };
    }
    if (route.operationId === "createDiagram" || route.operationId === "updateDiagram" || route.operationId === "createFolder") {
      responses["409"] = { ...errorJson, description: "The path already exists, or the file changed." };
    }
    const operation: Record<string, unknown> = {
      operationId: route.operationId,
      summary: route.summary,
      tags: [route.tag],
      security: route.scope === "public" ? [] : [{ bearerAuth: [] }],
      responses,
    };
    const parameters = operationParameters(route.operationId);
    if (parameters.length > 0) operation.parameters = parameters;
    const requestBody = operationBody(route.operationId);
    if (requestBody) {
      const examples = REQUEST_EXAMPLES[route.operationId];
      const media = (requestBody.content as { "application/json"?: { examples?: unknown } })["application/json"];
      if (examples && media && !media.examples) media.examples = examples;
      operation.requestBody = requestBody;
    }
    item[route.method] = operation;
    paths[specPath] = item;
  }

  return {
    openapi: "3.0.3",
    info: {
      title: "NerdGram1337 automation API",
      version: serverPackage.version,
      "x-contract-version": "1",
      description:
        "Versioned API for scripts and CI. info.version is the app version. x-contract-version and the X-API-Version response header are the API contract, currently 1. Browser routes under /api are a separate unversioned surface and do not use these tokens. Tokens are created in Settings. The default bind is loopback. A Host setting or HOST can open a tool port on a trusted network. A token does not protect the browser routes. Optional limit and cursor page list results. Omitting both returns the full list. Contract 1 stays valid. Dates createdAt, namedAt, and heartbeatAt are ISO strings. mtimeMs is epoch milliseconds. Boolean query flags accept 0, 1, true, and false.",
    },
    servers: [{ url: "/" }],
    tags: [
      { name: "Meta" },
      { name: "Diagrams" },
      { name: "Lint" },
      { name: "Render" },
      { name: "Generate" },
      { name: "Translators" },
      { name: "Exporters" },
      { name: "History" },
      { name: "Replace" },
      ...TOOL_ROUTE_KINDS.map((item) => ({ name: item.tag })),
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "API token",
          description: "Authorization: Bearer ng_…  Scope is read or read-write. A read-write token can read.",
        },
      },
      schemas: {
        Error: errorSchema,
        ...SHARED_SCHEMAS,
        ...networkOpenApiSchemas(),
        ...graphOpenApiSchemas(),
      },
    },
    paths,
  };
}
