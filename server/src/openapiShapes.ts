/**
 * Response bodies and request examples for the OpenAPI document.
 * Field names match the JSON the handlers return.
 */
import { TOOL_KINDS } from "./toolKinds.js";

const rowIssue = {
  type: "object",
  properties: {
    row: { type: "integer", description: "1-based source row. Omitted for a network JSON field." },
    message: { type: "string" },
    path: { type: "string", description: "JSON pointer, such as /devices/0/serial." },
  },
  required: ["message"],
};

const counts = {
  type: "object",
  properties: {
    nodes: { type: "integer" },
    edges: { type: "integer" },
    groups: { type: "integer" },
  },
  required: ["nodes", "edges", "groups"],
};

const diagramFile = {
  type: "object",
  properties: {
    path: { type: "string" },
    name: { type: "string" },
    content: { type: "string" },
    mtimeMs: { type: "number" },
    size: { type: "integer" },
    hash: { type: "string" },
  },
  required: ["path", "content"],
};

const writtenFile = {
  type: "object",
  properties: {
    path: { type: "string" },
    mtimeMs: { type: "number" },
    size: { type: "integer" },
    hash: { type: "string" },
    unchanged: { type: "boolean" },
  },
  required: ["path", "mtimeMs", "size", "hash"],
};

const revision = {
  type: "object",
  properties: {
    id: { type: "string" },
    createdAt: { type: "string" },
    mtimeMs: { type: "number" },
    size: { type: "integer" },
    hash: { type: "string" },
    name: { type: "string", nullable: true },
    note: { type: "string", nullable: true },
    namedAt: { type: "string", nullable: true },
    instanceName: {
      type: "string",
      nullable: true,
      description: "Instance name that saved this revision. Null when none was set, including older revisions.",
    },
  },
  required: ["id", "createdAt", "mtimeMs", "size", "hash"],
};

const treeNode = {
  type: "object",
  properties: {
    name: { type: "string" },
    path: { type: "string" },
    type: { type: "string", enum: ["file", "folder"] },
    mtimeMs: { type: "number" },
    size: { type: "integer" },
    layers: {
      type: "boolean",
      description: "True when this diagram is a flowchart with layered views turned on. Absent on folders.",
    },
    children: { type: "array", items: { type: "object" } },
  },
  required: ["name", "path", "type", "mtimeMs"],
};

const generatedResult = {
  type: "object",
  properties: {
    path: { type: "string" },
    dataPath: { type: "string" },
    edgesPath: { type: "string" },
    mermaid: { type: "string" },
    counts,
    warnings: { type: "array", items: rowIssue },
    created: {
      type: "boolean",
      description: "True when this upsert created the diagram. False when it updated the generated block. Create-only generate omits this.",
    },
  },
  required: ["path", "mermaid", "counts", "warnings"],
};

const previewResult = {
  type: "object",
  properties: {
    format: { type: "string" },
    shape: { type: "string" },
    headers: { type: "array", items: { type: "string" } },
    edgesHeaders: { type: "array", items: { type: "string" } },
    mapping: { type: "object", additionalProperties: { type: "string" } },
    edgesMapping: { type: "object", additionalProperties: { type: "string" } },
    errors: { type: "array", items: rowIssue },
    warnings: { type: "array", items: rowIssue },
    model: { type: "object" },
    mermaid: { type: "string" },
    counts,
    direction: { type: "string" },
    grouping: { type: "boolean" },
    source: { type: "object" },
  },
  required: ["format", "shape", "mermaid", "counts", "errors", "warnings"],
};

const lintDiagnostic = {
  type: "object",
  properties: {
    ruleId: { type: "string" },
    severity: { type: "string", enum: ["error", "warning"] },
    message: { type: "string" },
    from: { type: "integer" },
    to: { type: "integer" },
    line: { type: "integer" },
    column: { type: "integer" },
    subject: { type: "string" },
    fixes: { type: "array", items: { type: "object" } },
  },
  required: ["ruleId", "severity", "message", "line", "column"],
};

export const RESPONSE_SCHEMAS: Record<string, Record<string, unknown>> = {
  getOpenApi: { type: "object", description: "This OpenAPI 3.0 document." },
  getNetworkSchema: {
    type: "object",
    description:
      "JSON Schema for the network document. The same document as docs/schema/network.schema.json. The repository file keeps $id http://127.0.0.1:8787/api/v1/schema/network.json. The served copy sets $id from the request host and port.",
  },
  getGraphSchema: {
    type: "object",
    description:
      "JSON Schema for generic nodes, edges, and links. The repository file keeps $id http://127.0.0.1:8787/api/v1/schema/graph.json. The served copy sets $id from the request host and port.",
  },
  listDiagrams: {
    type: "object",
    properties: {
      path: { type: "string" },
      folders: { type: "array", items: treeNode },
      files: { type: "array", items: treeNode },
    },
    required: ["path", "folders", "files"],
  },
  findValue: {
    type: "object",
    properties: {
      query: { type: "string" },
      as: { type: "string", enum: ["address", "prefix", "vlan", "text"] },
      truncated: { type: "boolean" },
      documents: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["diagram", "cablemap", "circuits", "runbook", "racks", "ipplan", "site"] },
            path: { type: "string" },
            name: { type: "string" },
            more: { type: "integer" },
            matches: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  where: { type: "string" },
                  field: { type: "string" },
                  value: { type: "string" },
                  relation: { type: "string", enum: ["equal", "contains", "inside", "text"] },
                  target: {
                    type: "object",
                    description:
                      "Where the match opens. line is a diagram source line. cable, fiberCable, and splicePoint are parts of a cable map. The other documents give view (the editor tab), row (a row id), and field (a column or form field id).",
                    properties: {
                      line: { type: "integer" },
                      cable: { type: "string" },
                      fiberCable: { type: "string" },
                      splicePoint: { type: "string" },
                      view: { type: "string" },
                      row: { type: "string" },
                      field: { type: "string" },
                    },
                  },
                },
                required: ["where", "field", "value", "relation"],
              },
            },
          },
          required: ["kind", "path", "name", "matches", "more"],
        },
      },
    },
    required: ["query", "as", "documents", "truncated"],
  },
  searchDiagrams: {
    type: "object",
    properties: {
      query: { type: "string" },
      truncated: { type: "boolean" },
      hits: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            name: { type: "string" },
            title: { type: "string", nullable: true },
            rank: { type: "number" },
            field: { type: "string" },
            element: { type: "string", nullable: true },
            label: { type: "string" },
            line: { type: "integer", nullable: true },
            snippet: { type: "string" },
            matchStart: { type: "integer" },
            matchLength: { type: "integer" },
          },
          required: ["path", "name", "snippet"],
        },
      },
    },
    required: ["query", "truncated", "hits"],
  },
  getDiagram: diagramFile,
  createDiagram: writtenFile,
  updateDiagram: writtenFile,
  renameDiagram: {
    type: "object",
    properties: {
      path: { type: "string" },
      updated: { type: "array", items: { type: "string" } },
      dataFiles: {
        type: "array",
        items: {
          type: "object",
          properties: { from: { type: "string" }, to: { type: "string" } },
          required: ["from", "to"],
        },
      },
    },
    required: ["path", "updated", "dataFiles"],
  },
  moveDiagram: {
    type: "object",
    properties: {
      path: { type: "string" },
      updated: { type: "array", items: { type: "string" } },
      dataFiles: { type: "array", items: { type: "object" } },
    },
    required: ["path", "updated"],
  },
  duplicateDiagram: {
    type: "object",
    properties: {
      path: { type: "string" },
      type: { type: "string", enum: ["file", "folder"] },
      dataFiles: { type: "array", items: { type: "object" } },
    },
    required: ["path", "type"],
  },
  deleteDiagram: {
    type: "object",
    properties: {
      path: { type: "string" },
      trashed: { type: "boolean" },
      message: { type: "string" },
      dataKept: {
        type: "array",
        items: {
          type: "object",
          properties: {
            file: { type: "string" },
            diagrams: { type: "array", items: { type: "string" } },
          },
          required: ["file", "diagrams"],
        },
      },
    },
    required: ["path", "trashed"],
  },
  createFolder: {
    type: "object",
    properties: { path: { type: "string" } },
    required: ["path"],
  },
  exportDiagrams: {
    type: "object",
    properties: {
      path: { type: "string" },
      files: {
        type: "array",
        items: {
          type: "object",
          properties: { path: { type: "string" }, content: { type: "string" } },
          required: ["path", "content"],
        },
      },
    },
    required: ["path", "files"],
  },
  previewLinkRepairs: { $ref: "#/components/schemas/LinkRepairPlan" },
  applyLinkRepairs: { $ref: "#/components/schemas/LinkRepairPlan" },
  lintWorkspace: {
    type: "object",
    description: "One diagram returns path and diagnostics. One tool document returns path, kind, diagnostics, and muted, and its diagnostics have the shape under documents. The whole workspace returns checked, diagrams, unreadable, and muted for the diagrams, and documents for the tool documents. muted is paths only, with no warning text. Muted warnings are omitted. Errors stay.",
    properties: {
      path: { type: "string" },
      diagnostics: { type: "array", items: lintDiagnostic },
      checked: { type: "integer" },
      relinted: { type: "integer", description: "Files whose content was parsed on this pass." },
      durationMs: { type: "integer" },
      cachedAt: { type: "string", description: "ISO time the pass finished." },
      diagrams: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            diagnostics: { type: "array", items: lintDiagnostic },
          },
          required: ["path", "diagnostics"],
        },
      },
      unreadable: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            code: { type: "string" },
            message: { type: "string" },
          },
          required: ["path", "code", "message"],
        },
      },
      muted: {
        type: "array",
        items: { type: "string" },
        description: "Diagrams whose warnings are muted. Paths only, with no warning text.",
      },
      documents: {
        type: "object",
        description: "Cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages.",
        properties: {
          checked: { type: "integer" },
          relinted: { type: "integer", description: "Documents read and checked on this pass." },
          items: {
            type: "array",
            description: "Documents with a finding.",
            items: {
              type: "object",
              properties: {
                path: { type: "string" },
                kind: { type: "string", enum: [...TOOL_KINDS] },
                diagnostics: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      severity: { type: "string", enum: ["error", "warning"], description: "error is a file that is not the document its name says." },
                      message: { type: "string" },
                      where: { type: "string", description: "The part of the document, such as Devices. Blank for the whole file." },
                      target: { type: "object", description: "The tab, row, and field the editor opens." },
                    },
                    required: ["severity", "message", "where"],
                  },
                },
              },
              required: ["path", "kind", "diagnostics"],
            },
          },
          unreadable: { type: "array", items: { type: "object", properties: { path: { type: "string" }, code: { type: "string" }, message: { type: "string" } }, required: ["path", "code", "message"] } },
          muted: { type: "array", items: { type: "string" } },
        },
        required: ["checked", "relinted", "items", "unreadable", "muted"],
      },
    },
  },
  checkCableMapNeighbors: {
    type: "object",
    properties: {
      path: { type: "string" },
      protocol: { type: "string", enum: ["cdp", "lldp"] },
      devices: { type: "array", items: { type: "string" }, description: "The devices whose output was read." },
      neighbors: { type: "integer", description: "Links read. One link seen from both ends counts once." },
      matched: { type: "integer" },
      differences: { type: "integer", description: "Findings other than unnamed and unseen." },
      unseen: { type: "integer", description: "Recorded cables whose port reports no neighbor." },
      findings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["different", "port", "missing", "no-port", "incomplete", "unnamed", "unseen"] },
            line: { type: "integer", description: "Line in the output, from 1. 0 for a cable the output does not show." },
            device: { type: "string" },
            port: { type: "string" },
            neighbor: { type: "string" },
            neighborPort: { type: "string" },
            cable: { type: "string", description: "The recorded cable, or blank when there is none." },
            path: { type: "string", description: "The cable map that records it, or blank." },
            message: { type: "string" },
          },
        },
      },
      more: { type: "integer", description: "Findings past the first 500." },
      notes: { type: "array", items: { type: "string" } },
      summary: { type: "string" },
    },
  },
  checkIpPlanConfig: {
    type: "object",
    properties: {
      path: { type: "string" },
      format: { type: "string", enum: ["ios", "nxos", "eos", "junos", "junos-set"], description: "The format used, sent or detected." },
      addresses: { type: "integer", description: "Interface addresses read." },
      vlans: { type: "integer", description: "Different VLANs read." },
      findings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["no-subnet", "prefix-length", "gateway", "vrf", "duplicate", "vlan-missing", "vlan-name"] },
            line: { type: "integer", description: "Line in the configuration, from 1." },
            message: { type: "string" },
            table: { type: "string", enum: ["subnets", "vlans"] },
            rowId: { type: "string", nullable: true, description: "The plan row, when one is involved." },
          },
          required: ["kind", "line", "message", "table", "rowId"],
        },
      },
      summary: { type: "string" },
    },
    required: ["path", "format", "addresses", "vlans", "findings", "summary"],
  },
  lintSource: {
    type: "object",
    properties: { diagnostics: { type: "array", items: lintDiagnostic } },
    required: ["diagnostics"],
  },
  previewGenerate: previewResult,
  generateDiagram: generatedResult,
  upsertDiagram: generatedResult,
  refreshDiagram: {
    type: "object",
    properties: {
      path: { type: "string" },
      mermaid: { type: "string" },
      saved: { type: "boolean" },
      mtimeMs: { type: "number" },
      hash: { type: "string" },
      counts: counts,
      warnings: { type: "array", items: rowIssue },
    },
    required: ["path", "mermaid", "saved"],
  },
  listHistory: {
    type: "object",
    properties: {
      path: { type: "string" },
      retention: { type: "integer" },
      baselineCap: { type: "integer" },
      baselineCount: { type: "integer" },
      revisions: { type: "array", items: revision },
    },
    required: ["path", "retention", "revisions"],
  },
  diffHistory: {
    type: "object",
    properties: {
      path: { type: "string" },
      semantic: { type: "boolean" },
      diagramType: { type: "string" },
      from: { type: "object" },
      to: { type: "object" },
      text: { type: "object" },
      nodes: { type: "object" },
      edges: { type: "object" },
    },
    required: ["path", "from", "to"],
  },
  createBaseline: revision,
  updateBaseline: revision,
  deleteBaseline: {
    type: "object",
    properties: {
      path: { type: "string" },
      id: { type: "string" },
      pruned: { type: "boolean" },
      revision: {
        ...revision,
        nullable: true,
        description: "The revision after the baseline name is removed. Null when that revision was pruned.",
      },
    },
    required: ["path", "id", "pruned"],
  },
  previewReplace: { type: "object", description: "Find-and-replace preview. files lists matches. Nothing is written." },
  applyReplace: {
    type: "object",
    properties: {
      operationId: { type: "string", nullable: true },
      changed: { type: "array", items: { type: "object" } },
      skipped: { type: "array", items: { type: "object" } },
      errors: { type: "array", items: { type: "object" } },
      totals: { type: "object" },
    },
    required: ["changed", "skipped", "errors", "totals"],
  },
  undoReplace: {
    type: "object",
    properties: {
      id: { type: "string" },
      restored: { type: "array", items: { type: "object" } },
      skipped: { type: "array", items: { type: "object" } },
      errors: { type: "array", items: { type: "object" } },
    },
    required: ["id", "restored", "skipped", "errors"],
  },
  listTranslators: {
    type: "object",
    properties: {
      translators: { type: "array", items: { $ref: "#/components/schemas/TranslatorDescriptor" } },
    },
    required: ["translators"],
  },
  convertSource: {
    type: "object",
    properties: {
      source: { type: "string" },
      document: { $ref: "#/components/schemas/NetworkDocument" },
      warnings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            message: { type: "string" },
          },
          required: ["path", "message"],
        },
      },
      upsert: { type: "object", description: "Present when path and view upserted the document." },
    },
    required: ["source", "document", "warnings"],
  },
  listExporters: {
    type: "object",
    properties: {
      exporters: { type: "array", items: { $ref: "#/components/schemas/ExporterDescriptor" } },
    },
    required: ["exporters"],
  },
  exportTarget: {
    type: "object",
    properties: {
      target: { type: "string" },
      filename: { type: "string" },
      text: { type: "string", description: "Primary file text." },
      files: {
        type: "array",
        items: {
          type: "object",
          properties: { name: { type: "string" }, text: { type: "string" } },
          required: ["name", "text"],
        },
      },
      warnings: {
        type: "array",
        items: {
          type: "object",
          properties: { path: { type: "string" }, message: { type: "string" } },
          required: ["path", "message"],
        },
      },
      mimeType: { type: "string" },
      extension: { type: "string" },
      bytes: { type: "integer" },
      archive: {
        type: "object",
        description: "Present when the target writes more than one file.",
        properties: {
          filename: { type: "string" },
          mimeType: { type: "string" },
          base64: { type: "string" },
        },
      },
    },
    required: ["target", "filename", "text", "files", "warnings", "mimeType", "bytes"],
  },
};

export const SHARED_SCHEMAS: Record<string, unknown> = {
  TranslatorDescriptor: {
    type: "object",
    description: "One installed translator. id is the convert path segment. name, formatHint, and placeholder are for a picker. acceptedExtensions lists the upload types. It is .txt when a module omits it.",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      formatHint: { type: "string" },
      placeholder: { type: "string" },
      acceptedExtensions: { type: "array", items: { type: "string" } },
    },
    required: ["id", "name", "formatHint", "placeholder", "acceptedExtensions"],
  },
  ExporterDescriptor: {
    type: "object",
    description: "One installed design exporter. id is the export path segment.",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      extension: { type: "string" },
      mimeType: { type: "string" },
      description: { type: "string" },
    },
    required: ["id", "name", "extension", "mimeType", "description"],
  },
  LinkRepairPlan: {
    type: "object",
    properties: {
      suggestions: { type: "array", items: { type: "object" } },
      changes: { type: "array", items: { type: "object" } },
      dataFiles: { type: "array", items: { type: "object" } },
      applied: { type: "boolean" },
      saved: { type: "array", items: { type: "string" } },
    },
    required: ["suggestions", "changes", "dataFiles", "applied", "saved"],
  },
};

const networkExample = {
  schemaVersion: 1,
  format: "network",
  devices: [
    { name: "core", platform: "ios-xe", role: "router", site: "HQ" },
    { name: "dist", platform: "nxos", role: "switch", site: "HQ" },
  ],
  interfaces: [
    { device: "core", name: "Gi0/0", description: "to dist", ipv4: [{ address: "10.0.0.1", prefix: 30 }] },
    { device: "dist", name: "Gi0/1", description: "to core", ipv4: [{ address: "10.0.0.2", prefix: 30 }] },
  ],
  links: [{ a: { device: "core", interface: "Gi0/0" }, b: { device: "dist", interface: "Gi0/1" }, label: "uplink" }],
};

const networkText = JSON.stringify(networkExample);

export const REQUEST_EXAMPLES: Record<string, Record<string, { summary: string; value: unknown }>> = {
  createDiagram: {
    flowchart: {
      summary: "Create a flowchart",
      value: { path: "WAN.mmd", content: "flowchart LR\n  A-->B\n" },
    },
  },
  updateDiagram: {
    overwrite: {
      summary: "Overwrite an existing diagram",
      value: { path: "WAN.mmd", content: "flowchart LR\n  A-->B\n", force: true },
    },
  },
  renameDiagram: {
    rename: { summary: "Rename a diagram", value: { from: "WAN.mmd", to: "Edge.mmd" } },
  },
  moveDiagram: {
    move: { summary: "Move into a folder", value: { from: "Edge.mmd", toFolder: "Sites" } },
  },
  duplicateDiagram: {
    copy: { summary: "Duplicate and copy the data file", value: { path: "Campus-L3.mmd", copyData: true } },
  },
  deleteDiagram: {
    trash: { summary: "Trash a diagram and its data file", value: { path: "Notes.mmd", deleteData: true } },
  },
  createFolder: {
    folder: { summary: "Create a folder", value: { path: "Sites" } },
  },
  createSite: {
    site: {
      summary: "Link documents to a new site package",
      value: {
        path: "Sites/Dallas.site.json",
        document: {
          kind: "nerdgram.site",
          version: 1,
          name: "Dallas",
          fields: { siteName: "Dallas data center", siteCode: "DAL1" },
          links: [
            { path: "Sites/Campus.mmd" },
            { path: "Sites/Carriers.circuits.json", rows: { match: ["Dallas", "DAL1"], add: [], omit: [], vlans: [] } },
          ],
        },
      },
    },
  },
  checkCableMapNeighbors: {
    cdp: {
      summary: "Check a cable map against CDP output",
      value: {
        path: "Sites/Campus.cablemap.json",
        output: "core-sw1#show cdp neighbors detail\nDevice ID: access-sw1\nInterface: GigabitEthernet1/0/1,  Port ID (outgoing port): GigabitEthernet1/0/48\n",
      },
    },
  },
  checkIpPlanConfig: {
    ios: {
      summary: "Check a Cisco IOS configuration",
      value: { path: "Sites/Campus.ipplan.json", config: "interface Vlan10\n ip address 192.0.2.1 255.255.255.0\n", format: "ios" },
    },
  },
  lintSource: {
    source: { summary: "Lint unsaved source", value: { source: "flowchart LR\n  A-->B\n" } },
  },
  renderDiagram: {
    svg: { summary: "Render posted source to SVG", value: { source: "flowchart LR\n  A-->B\n", format: "svg" } },
  },
  previewGenerate: {
    networkLayer2: {
      summary: "Preview a network document grouped by platform",
      value: {
        format: "network",
        view: "l2",
        groupBy: "platform",
        text: networkText,
      },
    },
    genericGraph: {
      summary: "Preview a generic nodes and edges document",
      value: {
        format: "json",
        text: JSON.stringify({
          nodes: [{ id: "core", label: "Core" }],
          edges: [{ source: "core", target: "edge", label: "uplink" }],
        }),
      },
    },
  },
  generateDiagram: {
    networkCreate: {
      summary: "Create-only. 409 when the path exists.",
      value: { path: "Campus-L3.mmd", format: "network", view: "l3", text: networkText },
    },
  },
  upsertDiagram: {
    networkCreateOrUpdate: {
      summary: "Create the diagram, or update it on the next post of the same path",
      value: {
        path: "Campus-L2.mmd",
        format: "network",
        view: "l2",
        groupBy: "platform",
        text: networkText,
      },
    },
    groupBySite: {
      summary: "Layer 2 grouped by site",
      value: { path: "Campus-L2.mmd", format: "network", view: "l2", groupBy: "site", text: networkText },
    },
    layered: {
      summary: "Layer 2 and Layer 3 in one diagram, with element tags",
      value: { path: "Campus.mmd", format: "network", view: "layered", text: networkText },
    },
  },
  refreshDiagram: {
    save: {
      summary: "Refresh from posted text and write the diagram",
      value: { path: "Campus-L3.mmd", text: networkText, save: true, writeData: true },
    },
  },
  applyLinkRepairs: {
    preview: { summary: "Preview repairs", value: { dryRun: true } },
    apply: { summary: "Apply the preview", value: { dryRun: false, confirm: true } },
  },
  createBaseline: {
    name: { summary: "Save the current diagram as a baseline", value: { path: "WAN.mmd", name: "before-change" } },
  },
  updateBaseline: {
    note: { summary: "Set a baseline note", value: { path: "WAN.mmd", id: "rev-id", note: "Checked the edge." } },
  },
  deleteBaseline: {
    clear: { summary: "Remove a baseline name", value: { path: "WAN.mmd", id: "rev-id" } },
  },
  previewReplace: {
    find: { summary: "Preview a replace", value: { find: "Core", replace: "HQ-Core" } },
  },
  applyReplace: {
    apply: {
      summary: "Apply one file from the preview",
      value: { find: "Core", replace: "HQ-Core", files: [{ path: "WAN.mmd", hash: "preview-hash" }] },
    },
  },
  undoReplace: {
    undo: { summary: "Undo a replace", value: { id: "replace-id" } },
  },
};

export function jsonSuccess(schema: Record<string, unknown>, description = "Success."): Record<string, unknown> {
  return { description, content: { "application/json": { schema } } };
}
