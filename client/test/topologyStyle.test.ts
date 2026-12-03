import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { labelLift, labelSize, labelText, shortHostname } from "../src/topology/labels";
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

  it("lifts a label that would cover its neighbor", () => {
    const lifts = labelLift([
      { id: "a", x: 0, z: 0, halfWidth: 1.2 },
      { id: "b", x: 0.2, z: 0.05, halfWidth: 1.2 },
    ]);
    expect(lifts.get("a")).toEqual({ x: 0, y: 0 });
    expect(lifts.get("b")?.y).toBeGreaterThan(0);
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
