import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appendLinkTube, beamFacesCamera, colorDistance, sampledSurfaceColor, emptyLinkTube } from "../src/topology/beams";
import {
  anchorOnSpoke,
  countLabelOverlaps,
  FLAT_LABEL_SCREEN_PAD,
  flatLabelCard,
  flatLabelWidthAfterScale,
  LABEL_ANCHOR_GAP,
  labelSize,
  labelText,
  leaderSegment,
  mergeGlyphOverrun,
  NODE_MARK_RADIUS,
  placeLabels,
  radialHalfExtent,
  shortHostname,
  shortNamesFromStorage,
  widenFlatLabels,
} from "../src/topology/labels";
import { boundsOf, fitCamera, layoutTopology, pointInFrustum } from "../src/topology/layout";
import { curvePoints, deviceRole, parseThemeColor, resolveThemeValue, TOPO_BUNDLE_VAR, TOPO_FLOOR_VAR, TOPO_LINK_VAR } from "../src/topology/look";

const LONG_NAME = "ga-atl-lkv-trans-sw01.lab.example.invalid";

describe("topology labels and look", () => {
  it("sizes a long hostname to the full measured text", () => {
    expect(LONG_NAME.length).toBeGreaterThan(40);
    expect(labelText(LONG_NAME, false)).toBe(LONG_NAME);
    expect(shortHostname(LONG_NAME)).toBe("ga-atl-lkv-trans-sw01");
    expect(labelText(LONG_NAME, true)).toBe("ga-atl-lkv-trans-sw01");
    const size = labelSize(LONG_NAME, 2, 4, () => LONG_NAME.length * 14);
    expect(size.text).toBe(LONG_NAME);
    expect(size.cssWidth).toBeGreaterThanOrEqual(size.textWidth);
    expect(size.width).toBeGreaterThan(size.cssWidth);
    expect(size.textWidth).toBe(LONG_NAME.length * 14);
  });

  it("sizes a 2-D card to at least the measured text", () => {
    const text = "core-sw01-x.datacenter-east.corp.example.com";
    expect(text.length).toBeGreaterThan(40);
    const card = flatLabelCard(text, () => text.length * 56);
    expect(card.width).toBeGreaterThanOrEqual(card.textWidth);
    expect(card.textWidth).toBeCloseTo((text.length * 56 * 0.28) / 100);
    expect(card.width).toBeGreaterThan(text.length * 0.11);
    const panePx = ((card.width - card.textWidth) / 180) * 800;
    expect(panePx).toBeGreaterThanOrEqual(3);
  });

  it("keeps padding on 2-D cards after the viewBox scale for full and short names", () => {
    const pane = 960;
    const glyphOverrun = 1.6;
    const host = (index: number) => `edge-${String(index).padStart(3, "0")}-x.datacenter-east.corp.example.com`;
    for (const neighbors of [10, 50, 200]) {
      for (const short of [false, true]) {
        const nodes = [{ id: "core", source: true }];
        const edges: { localDevice: string; remoteDevice: string }[] = [];
        for (let index = 1; index <= neighbors; index += 1) {
          const id = `n${index}`;
          nodes.push({ id, source: false });
          edges.push({ localDevice: "core", remoteDevice: id });
          if (index % 4 === 0) edges.push({ localDevice: "core", remoteDevice: id });
        }
        const positions = layoutTopology(nodes, edges);
        const bounds = boundsOf(positions.values());
        const names = new Map<string, string>([["core", "core-sw01-x.datacenter-east.corp.example.com"]]);
        nodes.forEach((node, index) => {
          if (node.id !== "core") names.set(node.id, host(index));
        });
        const cards = new Map(
          [...names].map(([id, name]) => [id, flatLabelCard(labelText(name, short), () => labelText(name, short).length * 56)] as const),
        );
        let cx = 0;
        let cz = 0;
        for (const point of positions.values()) {
          cx += point.x;
          cz += point.z;
        }
        const center = { x: cx / nodes.length, z: cz / nodes.length };
        const anchors = (widths: ReadonlyMap<string, number> | null) =>
          nodes.map((node) => {
            const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
            const card = cards.get(node.id);
            return {
              id: node.id,
              x: point.x,
              z: point.z,
              halfWidth: (widths?.get(node.id) ?? card?.width ?? 0.4) / 2,
              halfHeight: (card?.height ?? 0.3) / 2,
              priority: node.source ? 2 : 1,
            };
          });
        const overrun = new Map([...cards.keys()].map((id) => [id, glyphOverrun] as const));
        let placed = placeLabels(anchors(null), center);
        let fit = widenFlatLabels(cards, placed, bounds.radius, pane, overrun);
        placed = placeLabels(anchors(fit.widths), center);
        fit = widenFlatLabels(cards, placed, bounds.radius, pane, overrun);
        const scale = pane / (fit.half * 2);
        for (const [id, spot] of placed) {
          if (!spot.visible) continue;
          const card = cards.get(id);
          expect(card).toBeTruthy();
          const width = fit.widths.get(id) ?? card?.width ?? 0;
          const textPx = (card?.textWidth ?? 0) * scale + glyphOverrun;
          expect(width * scale).toBeGreaterThanOrEqual(textPx + FLAT_LABEL_SCREEN_PAD * 2 - 0.05);
        }
        const overlaps = countLabelOverlaps(placed, (id) => {
          const card = cards.get(id);
          return { halfWidth: (fit.widths.get(id) ?? card?.width ?? 0.4) / 2, halfHeight: (card?.height ?? 0.3) / 2 };
        });
        expect(overlaps).toBeLessThanOrEqual(2);
        if (neighbors === 200 && !short) {
          expect([...placed.values()].some((spot) => !spot.visible)).toBe(true);
        }
      }
    }
  });

  it("keeps visible long-name cards from piling up", () => {
    const host = (index: number) => `edge-${String(index).padStart(2, "0")}-x.datacenter-east.corp.example.com`;
    for (const neighbors of [10, 50, 200]) {
      const nodes = [{ id: "core", source: true }];
      const edges: { localDevice: string; remoteDevice: string }[] = [];
      for (let index = 1; index <= neighbors; index += 1) {
        const id = `n${index}`;
        nodes.push({ id, source: false });
        edges.push({ localDevice: "core", remoteDevice: id });
        if (index % 4 === 0) edges.push({ localDevice: "core", remoteDevice: id });
      }
      const positions = layoutTopology(nodes, edges);
      const names = new Map<string, string>([["core", "core-sw01-x.datacenter-east.corp.example.com"]]);
      nodes.forEach((node, index) => {
        if (node.id !== "core") names.set(node.id, host(index));
      });
      const cards = new Map(
        [...names.entries()].map(([id, name]) => {
          const card = flatLabelCard(name, () => name.length * 56);
          return [id, card] as const;
        }),
      );
      let cx = 0;
      let cz = 0;
      for (const point of positions.values()) {
        cx += point.x;
        cz += point.z;
      }
      const placed = placeLabels(
        nodes.map((node) => {
          const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
          const card = cards.get(node.id);
          return {
            id: node.id,
            x: point.x,
            z: point.z,
            halfWidth: (card?.width ?? 0.4) / 2,
            halfHeight: (card?.height ?? 0.3) / 2,
            priority: node.source ? 2 : 1,
          };
        }),
        { x: cx / nodes.length, z: cz / nodes.length },
      );
      const overlaps = countLabelOverlaps(placed, (id) => {
        const card = cards.get(id);
        return { halfWidth: (card?.width ?? 0.4) / 2, halfHeight: (card?.height ?? 0.3) / 2 };
      });
      expect(overlaps).toBeLessThanOrEqual(2);
      if (neighbors === 200) {
        const hiddenId = [...placed.entries()].find(([, spot]) => !spot.visible)?.[0];
        expect(hiddenId).toBeTruthy();
        const promoted = placeLabels(
          nodes.map((node) => {
            const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
            const card = cards.get(node.id);
            return {
              id: node.id,
              x: point.x,
              z: point.z,
              halfWidth: (card?.width ?? 0.4) / 2,
              halfHeight: (card?.height ?? 0.3) / 2,
              priority: node.id === hiddenId ? 4 : node.source ? 2 : 1,
            };
          }),
          { x: cx / nodes.length, z: cz / nodes.length },
        );
        expect(promoted.get(hiddenId!)?.visible).toBe(true);
      }
    }
  });

  it("remembers an explicit short-name choice and otherwise shortens long lists", () => {
    expect(shortNamesFromStorage(null, 10)).toBe(false);
    expect(shortNamesFromStorage(null, 50)).toBe(true);
    expect(shortNamesFromStorage("full", 200)).toBe(false);
    expect(shortNamesFromStorage("short", 10)).toBe(true);
  });

  it("fans parallel curves apart and maps firewalls to their own role", () => {
    const first = curvePoints({ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, 0, 2);
    const second = curvePoints({ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, 1, 2);
    const mid = Math.floor(first.length / 2);
    expect(first[mid]?.z).not.toBeCloseTo(second[mid]?.z ?? 0);
    expect(first[0]).toEqual({ x: 0, y: 0, z: 0 });
    expect(first[first.length - 1]).toEqual({ x: 4, y: 0, z: 0 });
    expect(deviceRole("other", "Firewall")).toBe("firewall");
    expect(deviceRole("router", "Router", "Cisco ASA5520")).toBe("firewall");
    expect(deviceRole("other", "", "Firepower 2110")).toBe("firewall");
    expect(deviceRole("switch", "Switch", "FTD")).toBe("firewall");
    expect(deviceRole("switch", "Switch", "C9300")).toBe("switch");
    expect(deviceRole("switch", "Switch")).toBe("switch");
    expect(deviceRole("wlan", "Wireless")).toBe("ap");
    expect(deviceRole("station", "Server")).toBe("server");
  });

  it("refits a full-name card after a short-name measurement", () => {
    const full = "edge-030-x.datacenter-east.corp.example.com";
    const shortKey = `n1\n${labelText(full, true)}`;
    const fullKey = `n1\n${full}`;
    expect(mergeGlyphOverrun({ [shortKey]: 0.2 }, { [fullKey]: 1.7 })).toEqual({ [shortKey]: 0.2, [fullKey]: 1.7 });
    expect(mergeGlyphOverrun({ [fullKey]: 0 }, { [fullKey]: 1.7 })?.[fullKey]).toBe(1.7);
    expect(mergeGlyphOverrun({ [fullKey]: 1.7 }, { [fullKey]: 1.8 })).toBeNull();
    const card = flatLabelCard(full, () => full.length * 56);
    const viewBox = 180;
    const pane = 960;
    const scale = pane / viewBox;
    const width = flatLabelWidthAfterScale(card, viewBox, pane, card.textWidth * scale + 1.7);
    expect(width * scale).toBeGreaterThanOrEqual(card.textWidth * scale + 1.7 + FLAT_LABEL_SCREEN_PAD * 2 - 0.05);
  });

  it("frames the 3-D camera inside the old wide margin without dropping the sphere", () => {
    for (const radius of [8, 40]) {
      const bounds = { cx: 0, cy: 0, cz: 0, radius };
      const fit = fitCamera(bounds);
      expect(fit.distance / radius).toBeGreaterThan(2.15);
      expect(fit.distance / radius).toBeLessThan(2.45);
      expect(pointInFrustum({ x: radius * 0.85, y: 0, z: 0 }, bounds)).toBe(true);
    }
  });

  it("does not hard-code a grey link colour in the scene", () => {
    const scene = readFileSync(path.resolve("src/topology/scene.ts"), "utf8");
    expect(scene).not.toContain("#888888");
    expect(scene).not.toContain("slice(0, 32)");
    expect(scene).toContain('import("three")');
    expect(scene).toContain("DoubleSide");
    expect(scene).toContain("LINK_RENDER_ORDER");
    expect(scene).not.toContain("scene.fog");
  });

  it("keeps link, bundle, and pulse colour at every orbit angle", () => {
    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    const light = themeBlock(css, ":root");
    const dark = { ...light, ...themeBlock(css, 'html[data-theme="dark"]') };
    const yaws = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
    for (const tokens of [light, dark]) {
      const link = parseThemeColor(resolveThemeValue(tokens[TOPO_LINK_VAR] ?? "", tokens));
      const bundle = parseThemeColor(resolveThemeValue(tokens[TOPO_BUNDLE_VAR] ?? "", tokens));
      const floor = parseThemeColor(resolveThemeValue(tokens[TOPO_FLOOR_VAR] ?? "", tokens));
      expect(link && bundle && floor).toBeTruthy();
      for (const neighbors of [10, 200]) {
        const nodes = [{ id: "core", source: true }];
        const edges: { localDevice: string; remoteDevice: string }[] = [];
        for (let index = 1; index <= neighbors; index += 1) {
          const id = `n${index}`;
          nodes.push({ id, source: false });
          edges.push({ localDevice: "core", remoteDevice: id });
          if (index % 4 === 0) edges.push({ localDevice: "core", remoteDevice: id });
        }
        const positions = layoutTopology(nodes, edges);
        for (const edge of edges) {
          const a = positions.get(edge.localDevice);
          const b = positions.get(edge.remoteDevice);
          expect(a && b).toBeTruthy();
          const curve = curvePoints(a!, b!, 0, 1);
          const tube = emptyLinkTube();
          appendLinkTube(tube, curve, 0.1);
          const beam = tube.positions;
          for (const yaw of yaws) {
            const facing = beamFacesCamera(beam, yaw);
            expect(facing).toBe(true);
            for (const token of [link!, bundle!]) {
              expect(colorDistance(sampledSurfaceColor(token, floor!, facing), token)).toBeLessThan(8);
              expect(colorDistance(sampledSurfaceColor(token, floor!, true), token)).toBeLessThan(8);
              expect(colorDistance(sampledSurfaceColor(token, floor!, false), floor!)).toBe(0);
            }
          }
        }
      }
    }
  });

  it("puts the middle device's card straight above it", () => {
    const placed = placeLabels([{ id: "hub", x: 0.1, z: 0.12, halfWidth: 1.6, halfHeight: 0.28 }], { x: 0, z: 0 });
    expect(placed.get("hub")?.x).toBeCloseTo(0.1, 6);
    expect(placed.get("hub")!.z).toBeLessThan(0.12 - NODE_MARK_RADIUS - 0.28);
  });

  it("gives Present the same label size the cards are measured for, and room under the button", () => {
    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    expect(css).not.toMatch(/is-presenting \.topology-label/);
    const rem = Number(css.match(/\.is-presenting \.topology-hint\s*\{\s*top:\s*([\d.]+)rem/)?.[1]);
    // The button starts at 0.75rem and is about 2.5rem tall.
    expect(rem).toBeGreaterThanOrEqual(4);
  });

  it("anchors a 2-D label on its spoke and leads a card that had to move", () => {
    const alone = placeLabels(
      [{ id: "edge", x: 4, z: 0, halfWidth: 1.2, halfHeight: 0.2 }],
      { x: 0, z: 0 },
    );
    const seat = alone.get("edge");
    expect(seat?.visible).toBe(true);
    expect(seat?.leader).toBe(false);
    expect(seat && cardClearance({ x: 4, z: 0 }, seat, 1.2, 0.2)).toBeCloseTo(LABEL_ANCHOR_GAP, 2);
    const line = leaderSegment({ x: 4, z: 0 }, seat!, 1.2, 0.2);
    expect(Math.hypot(line.x2 - line.x1, line.z2 - line.z1)).toBeGreaterThan(0);
    expect(line.x1).toBeCloseTo(4 + NODE_MARK_RADIUS, 2);

    const crowded = placeLabels(
      [
        { id: "a", x: 4, z: 0, halfWidth: 0.3, halfHeight: 0.15, priority: 2 },
        { id: "b", x: 4.5, z: 0, halfWidth: 0.3, halfHeight: 0.15, priority: 1 },
      ],
      { x: 0, z: 0 },
    );
    const moved = crowded.get("b");
    expect(moved?.leader).toBe(true);
    expect(moved?.visible).toBe(true);
    expect(crowded.get("a")?.leader).toBe(false);

    const host = (index: number) => `edge-${String(index).padStart(3, "0")}-x.datacenter-east.corp.example.com`;
    for (const neighbors of [10, 200]) {
      for (const short of [false, true]) {
        const nodes = [{ id: "core", source: true }];
        const edges: { localDevice: string; remoteDevice: string }[] = [];
        for (let index = 1; index <= neighbors; index += 1) {
          nodes.push({ id: `n${index}`, source: false });
          edges.push({ localDevice: "core", remoteDevice: `n${index}` });
        }
        const positions = layoutTopology(nodes, edges);
        const names = new Map<string, string>([["core", "core-sw01-x.datacenter-east.corp.example.com"]]);
        nodes.forEach((node, index) => {
          if (node.id !== "core") names.set(node.id, host(index));
        });
        let cx = 0;
        let cz = 0;
        for (const point of positions.values()) {
          cx += point.x;
          cz += point.z;
        }
        const center = { x: cx / nodes.length, z: cz / nodes.length };
        const placed = placeLabels(
          nodes.map((node) => {
            const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
            const name = labelText(names.get(node.id) ?? node.id, short);
            const card = flatLabelCard(name, () => name.length * 56);
            return {
              id: node.id,
              x: point.x,
              z: point.z,
              halfWidth: card.width / 2,
              halfHeight: card.height / 2,
              priority: node.source ? 2 : 1,
            };
          }),
          center,
        );
        for (const node of nodes) {
          const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
          const spot = placed.get(node.id);
          expect(spot).toBeTruthy();
          const name = labelText(names.get(node.id) ?? node.id, short);
          const card = flatLabelCard(name, () => name.length * 56);
          const { ux, uz } = spokeOf(point, center);
          const toward = ((spot!.x - point.x) * ux + (spot!.z - point.z) * uz) / (Math.hypot(spot!.x - point.x, spot!.z - point.z) || 1);
          expect(toward).toBeGreaterThan(0.98);
          if (!spot!.visible) continue;
          const clearance = cardClearance(point, spot!, card.width / 2, card.height / 2);
          if (spot!.leader) expect(clearance).toBeGreaterThan(LABEL_ANCHOR_GAP);
          else expect(clearance).toBeCloseTo(LABEL_ANCHOR_GAP, 1);
          const rest = anchorOnSpoke(point, center, card.width / 2, card.height / 2);
          if (!spot!.leader) {
            expect(spot!.x).toBeCloseTo(rest.x, 2);
            expect(spot!.z).toBeCloseTo(rest.z, 2);
          }
        }
      }
    }
  });
});

function cardClearance(
  node: { x: number; z: number },
  card: { x: number; z: number },
  halfWidth: number,
  halfHeight: number,
): number {
  const dx = card.x - node.x;
  const dz = card.z - node.z;
  const len = Math.hypot(dx, dz) || 1;
  return len - radialHalfExtent(halfWidth, halfHeight, dx / len, dz / len) - NODE_MARK_RADIUS;
}

function spokeOf(node: { x: number; z: number }, center: { x: number; z: number }): { ux: number; uz: number } {
  let dx = node.x - center.x;
  let dz = node.z - center.z;
  let len = Math.hypot(dx, dz);
  if (len < NODE_MARK_RADIUS) {
    dx = 0;
    dz = -1;
    len = 1;
  }
  return { ux: dx / len, uz: dz / len };
}

function themeBlock(css: string, header: string): Record<string, string> {
  const start = css.indexOf(header);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    else if (css[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        const body = css.slice(open + 1, index);
        const tokens: Record<string, string> = {};
        for (const match of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
          tokens[`--${match[1]}`] = match[2]?.trim() ?? "";
        }
        return tokens;
      }
    }
  }
  return {};
}
