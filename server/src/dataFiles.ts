/** Extensions stored next to a generated diagram and copied by Git sync. */
/** `.network.json` is listed before `.json` so a network file is not treated as a table. */
export const DATA_FILE_EXTENSIONS = [".network.json", ".csv", ".json", ".cdp", ".lldp", ".route", ".arpmac"] as const;

export type DataFileExtension = (typeof DATA_FILE_EXTENSIONS)[number];

export function dataFileExtension(name: string): DataFileExtension | "" {
  const lower = name.toLowerCase();
  // A cable map, a circuit inventory, a change runbook, a rack elevation, an IP and VLAN plan, or a site package ends in .json but it is its own document, not diagram data.
  if (
    lower.endsWith(".cablemap.json") ||
    lower.endsWith(".circuits.json") ||
    lower.endsWith(".runbook.json") ||
    lower.endsWith(".racks.json") ||
    lower.endsWith(".ipplan.json") ||
    lower.endsWith(".site.json")
  ) {
    return "";
  }
  return DATA_FILE_EXTENSIONS.find((ext) => lower.endsWith(ext)) ?? "";
}

export function isDataFileName(name: string): boolean {
  return dataFileExtension(name) !== "";
}

export function extensionForFormat(format: string): "csv" | "json" | "cdp" | "lldp" | "network.json" | "route" | "arpmac" {
  if (format === "network") return "network.json";
  if (format === "json" || format === "cdp" || format === "lldp" || format === "route" || format === "arpmac") return format;
  return "csv";
}
