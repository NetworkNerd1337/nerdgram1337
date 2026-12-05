/** Which diagrams may open the 2-D and 3-D view. Templates never do. */
export function topologyOffered(format: string | undefined, template = false): boolean {
  if (template) return false;
  return format === "cdp" || format === "lldp" || format === "arpmac" || format === "route";
}

/** The port inventory, with vendor names. A routing diagram keeps its own view. */
export function macInventoryOffered(format: string | undefined): boolean {
  return format === "arpmac";
}
