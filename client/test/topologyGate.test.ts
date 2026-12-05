import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readDataSource } from "../../server/src/diagramData.ts";
import { macInventoryOffered, topologyOffered } from "../src/lib/topologyGate";

function source(format: string, file: string): string {
  return `---\nnerdgram:\n  source:\n    file: ${file}\n    format: ${format}\n    shape: links\n    mapping: {}\n    direction: LR\n    grouping: false\n---\nflowchart LR\n  A --> B\n`;
}

describe("topology gating", () => {
  it("offers the MAC view for an ARP/MAC diagram and for CDP or LLDP, and not for Welcome or routing chrome", () => {
    const welcome = readFileSync(path.resolve("..", "diagrams/Welcome.mmd"), "utf8");
    expect(readDataSource(welcome)).toBeNull();
    expect(topologyOffered(readDataSource(welcome)?.format)).toBe(false);
    expect(macInventoryOffered(readDataSource(welcome)?.format)).toBe(false);

    for (const format of ["arpmac", "cdp", "lldp"] as const) {
      const read = readDataSource(source(format, `Lab.${format}`));
      expect(topologyOffered(read?.format)).toBe(true);
    }
    expect(macInventoryOffered(readDataSource(source("arpmac", "Lab.arpmac"))?.format)).toBe(true);
    expect(macInventoryOffered(readDataSource(source("cdp", "Lab.cdp"))?.format)).toBe(false);

    const route = readDataSource(source("route", "Lab.route"));
    expect(topologyOffered(route?.format)).toBe(true);
    expect(macInventoryOffered(route?.format)).toBe(false);
    expect(topologyOffered("csv")).toBe(false);
    expect(topologyOffered("cdp", true)).toBe(false);
  });
});
