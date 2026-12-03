import { describe, expect, it } from "vitest";
import { layoutTopology } from "../src/topology/layout";

/**
 * CDP and LLDP both become this device-and-link model before layout.
 * The cost depends on the counts, not on which paste produced them.
 */
function capture(neighbors: number) {
  const nodes = [{ id: "core", source: true }];
  const edges: { localDevice: string; remoteDevice: string }[] = [];
  for (let index = 1; index <= neighbors; index += 1) {
    const id = `n${String(index).padStart(4, "0")}`;
    nodes.push({ id, source: false });
    edges.push({ localDevice: "core", remoteDevice: id });
    if (index % 5 === 0) edges.push({ localDevice: "core", remoteDevice: id });
  }
  return { nodes, edges };
}

describe("topology layout scale", () => {
  it("lays out 10, 50, 100, and 200 neighbors, including parallel links", () => {
    for (const neighbors of [10, 50, 100, 200]) {
      const { nodes, edges } = capture(neighbors);
      const started = performance.now();
      const positions = layoutTopology(nodes, edges);
      const elapsed = performance.now() - started;
      expect(positions.size).toBe(neighbors + 1);
      expect(elapsed).toBeLessThan(1000);
      for (const node of nodes) expect(positions.has(node.id)).toBe(true);
    }
  });
});
