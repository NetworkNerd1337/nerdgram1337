import { describe, expect, it } from "vitest";
import { parseCdpNeighbors } from "../src/neighbors/cdp.js";
import { parseLldpNeighbors } from "../src/neighbors/lldp.js";
import { modelFromLinks } from "../src/topology.js";

function cdp(neighbors: number): string {
  const blocks = Array.from({ length: neighbors }, (_, index) => {
    const n = String(index + 1).padStart(4, "0");
    const extra =
      index % 5 === 0
        ? `
-------------------------
Device ID: n${n}
Platform: cisco C9300,  Capabilities: Switch
Interface: Gi2/0/${index + 1},  Port ID (outgoing port): Gi1/0/2
`
        : "";
    return `-------------------------
Device ID: n${n}
Platform: cisco C9300,  Capabilities: Switch
Interface: Gi1/0/${index + 1},  Port ID (outgoing port): Gi1/0/1
${extra}`;
  });
  return `core#show cdp neighbors detail\n${blocks.join("\n")}\n`;
}

function lldp(neighbors: number): string {
  const blocks = Array.from({ length: neighbors }, (_, index) => {
    const n = String(index + 1).padStart(4, "0");
    const extra =
      index % 5 === 0
        ? `
------------------------------------------------
Local Intf: Gi2/0/${index + 1}
Chassis id: 0011.2233.${n}
Port id: Gi1/0/2
System Name: n${n}
System Description: Cisco IOS Software
System Capabilities: B
Enabled Capabilities: B
`
        : "";
    return `------------------------------------------------
Local Intf: Gi1/0/${index + 1}
Chassis id: 0011.2233.${n}
Port id: Gi1/0/1
System Name: n${n}
System Description: Cisco IOS Software
System Capabilities: B
Enabled Capabilities: B
${extra}`;
  });
  return `core#show lldp neighbors detail\n${blocks.join("\n")}\n`;
}

describe("topology capture scale", () => {
  it("parses CDP and LLDP at 10, 50, 100, and 200 neighbors into a model", () => {
    for (const neighbors of [10, 50, 100, 200]) {
      for (const parse of [parseCdpNeighbors, parseLldpNeighbors] as const) {
        const text = parse === parseCdpNeighbors ? cdp(neighbors) : lldp(neighbors);
        const started = performance.now();
        const parsed = parse(text);
        const model = modelFromLinks(parsed.links);
        const elapsed = performance.now() - started;
        expect(parsed.errors).toEqual([]);
        expect(model.devices.length).toBe(neighbors + 1);
        expect(model.links.length).toBeGreaterThanOrEqual(neighbors);
        expect(elapsed).toBeLessThan(1000);
      }
    }
  });
});
