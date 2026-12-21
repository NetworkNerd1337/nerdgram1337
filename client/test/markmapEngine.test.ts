import { createClassicTheme } from "@markmap/render";
import { describe, expect, it } from "vitest";
import {
  depthColor,
  foldLevelFor,
  inlineMarkmapTokens,
  mapItemIds,
  nerdgramTheme,
  recolorPrimitives,
  textMeasurer,
  toMarkmapTree,
  type MapLook,
} from "../src/lib/markmapEngine";

const look: MapLook = {
  palette: ["#aa0000", "#00aa00", "#0000aa"],
  ink: "#111111",
  line: "#999999",
  bg: "#fafafa",
  toggleBg: "#ffffff",
  font: "Test Sans, sans-serif",
};

describe("markmap engine helpers", () => {
  it("builds Markmap nodes from plain text labels with the views' own ids", () => {
    const node = toMarkmapTree({
      id: "a",
      label: "# not a heading *nor bold*",
      children: [{ id: "b", label: "hit", strong: true, children: [] }],
    });
    expect(node.id).toBe("a");
    expect(node.content).toEqual([{ type: "text", value: "# not a heading *nor bold*" }]);
    expect(node.children[0]?.content).toEqual([{ type: "strong", children: [{ type: "text", value: "hit" }] }]);
    expect(mapItemIds({ id: "a", label: "", children: [{ id: "b", label: "", children: [{ id: "c", label: "", children: [] }] }] })).toEqual(["a", "b", "c"]);
  });

  it("keeps Markmap 0.18 depth colours and expand levels", () => {
    expect(depthColor(look.palette, 0)).toBe("#00aa00");
    expect(depthColor(look.palette, 1)).toBe("#0000aa");
    expect(depthColor(look.palette, 2)).toBe("#aa0000");
    expect(depthColor([], 0)).toMatch(/^#/);
    expect(foldLevelFor(1)).toBe(0);
    expect(foldLevelFor(3)).toBe(2);
    expect(foldLevelFor(0)).toBe(0);
  });

  it("recolours the one branch colour, inside groups too", () => {
    const list = recolorPrimitives(
      [
        { kind: "path", d: "M0 0", stroke: "var(--mm-branch-0)" },
        { kind: "group", children: [{ kind: "rect", x: 0, y: 0, w: 1, h: 1, fill: "var(--mm-branch-0)", stroke: "var(--mm-toggle-bg)" }] },
      ] as never,
      "#123456",
    ) as unknown as { stroke?: string; children?: { fill?: string; stroke?: string }[] }[];
    expect(list[0]?.stroke).toBe("#123456");
    expect(list[1]?.children?.[0]?.fill).toBe("#123456");
    expect(list[1]?.children?.[0]?.stroke).toBe("var(--mm-toggle-bg)");
  });

  it("uses the app's resolved colours and font, with no dark override", () => {
    const theme = nerdgramTheme(createClassicTheme({ color: ["#000000"] }), look);
    expect(theme.tokens["mm-text"]).toBe(look.ink);
    expect(theme.tokens["mm-bg"]).toBe(look.bg);
    expect(theme.tokens["mm-toggle-bg"]).toBe(look.toggleBg);
    expect(theme.darkTokens).toBeUndefined();
    expect(theme.font.family).toBe(look.font);
  });

  it("writes every token into an export and drops the token stylesheet", () => {
    const tokens: Record<string, string> = { "--mm-text": "#111111", "--mm-bg": "#fafafa" };
    const svg = `<svg><style>.markmap{--mm-text:#111111;}</style><rect style="fill:var(--mm-bg)"/><tspan style="fill:var(--mm-text)">a</tspan><path style="stroke:var(--mm-gone, #abcdef)"/><path style="stroke:var(--mm-missing)"/></svg>`;
    const out = inlineMarkmapTokens(svg, (paint) => {
      const match = /^var\((--[\w-]+)(?:,\s*([^)]*))?\)$/.exec(paint);
      return match ? (tokens[match[1]!] ?? match[2]) : undefined;
    });
    expect(out).toBe(`<svg><rect style="fill:#fafafa"/><tspan style="fill:#111111">a</tspan><path style="stroke:#abcdef"/><path style="stroke:currentColor"/></svg>`);
  });

  it("estimates text width where there is no canvas", () => {
    const width = textMeasurer().measure("abcd", { family: "x", size: 10, weight: 400, style: "normal" } as never);
    expect(width).toBeGreaterThan(0);
  });
});
