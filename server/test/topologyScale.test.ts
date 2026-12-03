import { describe, expect, it } from "vitest";
import {
  boundsOf,
  layoutBoundsSane,
  layoutTopology,
  pointInFlatView,
  pointInFrustum,
} from "../../client/src/topology/layout.ts";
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
  it("keeps CDP and LLDP layouts finite and on screen at 50, 100, 150, and 200 neighbors", () => {
    for (const neighbors of [50, 100, 150, 200]) {
      for (const parse of [parseCdpNeighbors, parseLldpNeighbors] as const) {
        const text = parse === parseCdpNeighbors ? cdp(neighbors) : lldp(neighbors);
        const started = performance.now();
        const parsed = parse(text);
        const model = modelFromLinks(parsed.links);
        const positions = layoutTopology(model.devices, model.links);
        const elapsed = performance.now() - started;
        const bounds = boundsOf(positions.values());
        expect(parsed.errors).toEqual([]);
        expect(model.devices.length).toBe(neighbors + 1);
        expect(model.links.length).toBeGreaterThanOrEqual(neighbors);
        expect(elapsed).toBeLessThan(1000);
        expect(layoutBoundsSane(bounds, positions.size)).toBe(true);
        expect(bounds.radius).toBeLessThan(neighbors * 3);
        const flat = boundsOf([...positions.values()].map((point) => ({ x: point.x, y: point.z, z: 0 })));
        for (const point of positions.values()) {
          expect(pointInFrustum(point, bounds)).toBe(true);
          expect(pointInFlatView(point, flat)).toBe(true);
        }
      }
    }
  });
});
