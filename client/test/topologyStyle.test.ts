import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  countLabelOverlaps,
  FLAT_LABEL_SCREEN_PAD,
  flatLabelCard,
  labelSize,
  labelText,
  placeLabels,
  shortHostname,
  shortNamesFromStorage,
  widenFlatLabels,
} from "../src/topology/labels";
import { boundsOf, layoutTopology } from "../src/topology/layout";
import { curvePoints, deviceRole } from "../src/topology/look";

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
    expect(deviceRole("switch", "Switch")).toBe("switch");
    expect(deviceRole("wlan", "Wireless")).toBe("ap");
    expect(deviceRole("station", "Server")).toBe("server");
  });

  it("does not hard-code a grey link colour in the scene", () => {
    const scene = readFileSync(path.resolve("src/topology/scene.ts"), "utf8");
    expect(scene).not.toContain("#888888");
    expect(scene).not.toContain("slice(0, 32)");
    expect(scene).toContain('import("three")');
  });
});
