import { describe, expect, it } from "vitest";
import {
  boundsOf,
  layoutBoundsSane,
  layoutTopology,
  pointInFlatView,
  pointInFrustum,
} from "../src/topology/layout";

/**
 * Hub and spokes, with a second link on every fifth neighbor.
 * CDP and LLDP both become this shape before layout.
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
  it("keeps a finite starburst inside the camera and the 2-D view at 50, 100, 150, and 200", () => {
    for (const neighbors of [50, 100, 150, 200]) {
      const { nodes, edges } = capture(neighbors);
      const started = performance.now();
      const positions = layoutTopology(nodes, edges);
      const elapsed = performance.now() - started;
      const bounds = boundsOf(positions.values());
      expect(positions.size).toBe(neighbors + 1);
      expect(elapsed).toBeLessThan(1000);
      expect(layoutBoundsSane(bounds, positions.size)).toBe(true);
      expect(bounds.radius).toBeLessThan(neighbors * 3);
      const hub = positions.get("core");
      expect(hub).toBeTruthy();
      const hubDist = Math.hypot(hub!.x - bounds.cx, hub!.y - bounds.cy, hub!.z - bounds.cz);
      expect(hubDist).toBeLessThan(bounds.radius * 0.35);
      const flat = boundsOf([...positions.values()].map((point) => ({ x: point.x, y: point.z, z: 0 })));
      for (const point of positions.values()) {
        expect(Number.isFinite(point.x)).toBe(true);
        expect(Number.isFinite(point.y)).toBe(true);
        expect(Number.isFinite(point.z)).toBe(true);
        expect(pointInFrustum(point, bounds)).toBe(true);
        expect(pointInFlatView(point, flat)).toBe(true);
      }
    }
  });

  it("rejects a non-finite or absurd bound", () => {
    expect(layoutBoundsSane({ cx: 0, cy: 0, cz: 0, radius: Number.NaN }, 100)).toBe(false);
    expect(layoutBoundsSane({ cx: 0, cy: 0, cz: 0, radius: Number.POSITIVE_INFINITY }, 100)).toBe(false);
    expect(layoutBoundsSane({ cx: 0, cy: 0, cz: 0, radius: 1e10 }, 100)).toBe(false);
    expect(layoutBoundsSane({ cx: 0, cy: 0, cz: 0, radius: 20 }, 50)).toBe(true);
  });
});
