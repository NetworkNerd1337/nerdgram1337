import { describe, expect, it } from "vitest";
import {
  DEFAULT_TOPOLOGY_SIDE,
  TOPOLOGY_DIAGRAM_MIN,
  TOPOLOGY_SIDE_KEY,
  TOPOLOGY_DIVIDER_PX,
  TOPOLOGY_SIDE_MAX,
  TOPOLOGY_SIDE_MIN,
  readTopologySide,
  topologySplit,
  writeTopologySide,
} from "../src/lib/topologySplit";

describe("topology split", () => {
  it("keeps both panes at 1080p and on an ultrawide display", () => {
    const hd = topologySplit(DEFAULT_TOPOLOGY_SIDE, 1920);
    const fullHd = topologySplit(DEFAULT_TOPOLOGY_SIDE, 1920);
    const ultra = topologySplit(DEFAULT_TOPOLOGY_SIDE, 3440);
    expect(hd).toEqual(fullHd);
    expect(hd.side).toBe(DEFAULT_TOPOLOGY_SIDE);
    expect(hd.side).toBeGreaterThanOrEqual(TOPOLOGY_SIDE_MIN);
    expect(hd.diagram).toBe(1920 - TOPOLOGY_DIVIDER_PX - DEFAULT_TOPOLOGY_SIDE);
    expect(hd.diagram).toBeGreaterThanOrEqual(TOPOLOGY_DIAGRAM_MIN);
    expect(ultra.side).toBe(hd.side);
    expect(ultra.diagram).toBeGreaterThan(hd.diagram);
    expect(ultra.diagram).toBe(3440 - TOPOLOGY_DIVIDER_PX - DEFAULT_TOPOLOGY_SIDE);
  });

  it("caps the details panel and still leaves the diagram a minimum width", () => {
    const wide = topologySplit(900, 1920);
    expect(wide.side).toBe(TOPOLOGY_SIDE_MAX);
    expect(wide.diagram).toBeGreaterThanOrEqual(TOPOLOGY_DIAGRAM_MIN);
    const narrow = topologySplit(280, 500);
    expect(narrow.side + narrow.diagram + TOPOLOGY_DIVIDER_PX).toBe(500);
    expect(narrow.side).toBeGreaterThan(0);
    expect(narrow.diagram).toBeGreaterThan(0);
  });

  it("remembers a width and ignores a bad stored value", () => {
    const saved: Record<string, string> = {};
    const storage = {
      getItem: (key: string) => saved[key] ?? null,
      setItem: (key: string, value: string) => {
        saved[key] = value;
      },
    };
    writeTopologySide(storage, 360);
    expect(readTopologySide(storage)).toBe(360);
    saved[TOPOLOGY_SIDE_KEY] = "nope";
    expect(readTopologySide(storage)).toBe(DEFAULT_TOPOLOGY_SIDE);
  });
});
