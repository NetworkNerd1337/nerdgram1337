import { describe, expect, it } from "vitest";
import { effectiveDiagramTheme, initDirectiveTheme, parseDiagram } from "../src/lib/frontMatter";
import { previewCanvasSurface, themeBackground } from "../src/lib/svgBackground";

const body = "flowchart LR\n  A[Core] --> B[Edge]\n";

describe("page color for a %%{init}%% theme (#919)", () => {
  it("uses the directive's theme, not the app default", () => {
    const parsed = parseDiagram(`%%{init: {'theme':'dark'}}%%\n${body}`);
    expect(effectiveDiagramTheme(parsed)).toBe("dark");
    expect(themeBackground(effectiveDiagramTheme(parsed), parsed.themeVariables)).toBe("#13141f");
    expect(previewCanvasSurface(effectiveDiagramTheme(parsed), parsed.themeVariables)).toBe("#13141f");
  });

  it("keeps the app default page for a file with no theme", () => {
    const parsed = parseDiagram(body);
    expect(effectiveDiagramTheme(parsed)).toBe("classic-dark");
    expect(themeBackground(effectiveDiagramTheme(parsed), parsed.themeVariables)).toBe("#333333");
  });

  it("shows the directive's theme in the Theme menu", () => {
    const parsed = parseDiagram(`---\nconfig:\n  theme: forest\n---\n%%{init: {'theme':'dark'}}%%\n${body}`);
    expect(initDirectiveTheme(parsed) ?? parsed.theme).toBe("dark");
  });
});
