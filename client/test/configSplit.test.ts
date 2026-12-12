import { describe, expect, it } from "vitest";
import {
  CONFIG_DETAIL_MIN_PX,
  CONFIG_MAP_MIN_PX,
  CONFIG_SPLIT_DIVIDER_PX,
  CONFIG_SPLIT_KEY,
  DEFAULT_CONFIG_MAP_PX,
  clampConfigMapWidth,
  readConfigMapWidth,
  writeConfigMapWidth,
} from "../src/lib/configSplit";

describe("config explorer split", () => {
  it("clamps the map pane so both sides keep a minimum", () => {
    const available = 1000;
    expect(clampConfigMapWidth(10, available)).toBe(CONFIG_MAP_MIN_PX);
    expect(clampConfigMapWidth(900, available)).toBe(available - CONFIG_SPLIT_DIVIDER_PX - CONFIG_DETAIL_MIN_PX);
    expect(clampConfigMapWidth(DEFAULT_CONFIG_MAP_PX, available)).toBe(DEFAULT_CONFIG_MAP_PX);
  });

  it("shares a short stage instead of overflowing the minimums", () => {
    const available = CONFIG_MAP_MIN_PX + CONFIG_DETAIL_MIN_PX;
    const width = clampConfigMapWidth(800, available);
    expect(width).toBeLessThan(CONFIG_MAP_MIN_PX);
    expect(width).toBeGreaterThan(0);
  });

  it("remembers a width and falls back when storage is empty", () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        saved.set(key, value);
      },
    };
    expect(readConfigMapWidth(storage)).toBe(DEFAULT_CONFIG_MAP_PX);
    writeConfigMapWidth(storage, 480.4);
    expect(saved.get(CONFIG_SPLIT_KEY)).toBe("480");
    expect(readConfigMapWidth(storage)).toBe(480);
    expect(readConfigMapWidth({ getItem: () => "nope" })).toBe(DEFAULT_CONFIG_MAP_PX);
  });
});
