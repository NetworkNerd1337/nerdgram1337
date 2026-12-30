/**
 * The library's tool document kinds by file extension. No store code is imported here, so the CLI bundle,
 * the MCP proxy, and the OpenAPI builder can use it without loading the editors' stores.
 */
export const TOOL_KINDS = ["cablemaps", "circuits", "runbooks", "racks", "ipplans", "sites"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];

export const TOOL_KIND_INFO: Readonly<Record<ToolKind, { ext: string; label: string; title: string }>> = {
  cablemaps: { ext: ".cablemap.json", label: "cable map", title: "Cable maps" },
  circuits: { ext: ".circuits.json", label: "circuit inventory", title: "Circuit inventories" },
  runbooks: { ext: ".runbook.json", label: "change runbook", title: "Change runbooks" },
  racks: { ext: ".racks.json", label: "rack elevation", title: "Rack elevations" },
  ipplans: { ext: ".ipplan.json", label: "IP and VLAN plan", title: "IP and VLAN plans" },
  sites: { ext: ".site.json", label: "site package", title: "Site packages" },
};

export function isToolKind(value: unknown): value is ToolKind {
  return typeof value === "string" && (TOOL_KINDS as readonly string[]).includes(value);
}

export function toolKindExtension(kind: ToolKind): string {
  return TOOL_KIND_INFO[kind].ext;
}

/** The tool kind a workspace path names by its extension, or null for a diagram or any other file. */
export function toolKindOfPath(filePath: string): ToolKind | null {
  const lower = filePath.trim().toLowerCase();
  for (const kind of TOOL_KINDS) {
    if (lower.endsWith(TOOL_KIND_INFO[kind].ext)) return kind;
  }
  return null;
}

/** Every tool extension, for messages. */
export function toolExtensionsText(): string {
  return TOOL_KINDS.map((kind) => TOOL_KIND_INFO[kind].ext).join(", ");
}

/** Import formats for cable maps. The first is the default: a cable schedule CSV. The second is a NetBox cable export. */
export const CABLE_IMPORT_FORMATS = ["csv", "netbox"] as const;
export type CableImportFormat = (typeof CABLE_IMPORT_FORMATS)[number];
export const CABLE_IMPORT_FORMAT_TEXT = "csv is a cable schedule with a header row (the default). netbox is a NetBox cable export.";
