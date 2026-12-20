import { describe, expect, it } from "vitest";
import { lintDiagram } from "../src/diagramLint.js";
import {
  applyDiagramPatch,
  diagramInitConfig,
  effectiveDiagramTheme,
  initDirectiveTheme,
  parseDiagram,
} from "../src/frontMatter.js";
import { applyStyleToSource, emptyStyle, styleChanges, withoutNeoLook } from "../src/stylePresetModel.js";

const body = "flowchart LR\n  A[Core] --> B[Edge]\n";
const theme = (source: string) => effectiveDiagramTheme(parseDiagram(source));
const lookWarnings = (source: string) =>
  lintDiagram(source)
    .filter((item) => item.ruleId === "front-matter" && /neo look/.test(item.message))
    .map((item) => item.message);

describe("the theme a Mermaid 13 file is drawn with (#919)", () => {
  it("reads a %%{init}%% theme, which wins over front matter", () => {
    expect(theme(`%%{init: {'theme':'dark'}}%%\n${body}`)).toBe("dark");
    expect(theme(`---\nconfig:\n  theme: forest\n---\n%%{init: {'theme':'dark'}}%%\n${body}`)).toBe("dark");
    expect(initDirectiveTheme(parseDiagram(`%%{init: {'theme':'dark'}}%%\n${body}`))).toBe("dark");
    expect(initDirectiveTheme(parseDiagram(`---\nconfig:\n  theme: forest\n---\n${body}`))).toBeNull();
  });

  it("falls back to the front matter theme, look: neo, then the app default", () => {
    expect(theme(`---\nconfig:\n  theme: forest\n---\n${body}`)).toBe("forest");
    expect(theme(`---\nconfig:\n  look: neo\n---\n${body}`)).toBe("neo-dark");
    expect(theme(body)).toBe("classic-dark");
    expect(theme("---\nconfig: [\n---\nflowchart LR\n")).toBe("classic-dark");
  });

  it("matches the theme the renderer is given", () => {
    for (const source of [
      `%%{init: {'theme':'dark'}}%%\n${body}`,
      `---\nconfig:\n  theme: forest\n---\n${body}`,
      `---\nconfig:\n  look: neo\n---\n${body}`,
      body,
    ]) {
      expect(diagramInitConfig(source).theme).toBe(theme(source));
    }
  });
});

describe("changing the theme of a file with a %%{init}%% theme (#919)", () => {
  it("moves the directive into front matter so the new theme shows", () => {
    const source = `%%{init: {'theme':'dark', 'themeVariables': {'primaryColor':'#204060'}}}%%\n${body}`;
    const result = applyDiagramPatch(source, { theme: "forest" });
    expect(result.ok).toBe(true);
    expect(result.source).not.toContain("%%{init");
    const parsed = parseDiagram(result.source);
    expect(parsed.theme).toBe("forest");
    expect(parsed.themeVariables.primaryColor).toBe("#204060");
    expect(theme(result.source)).toBe("forest");
  });

  it("leaves a directive that sets no theme where it is", () => {
    const source = `%%{init: {'flowchart': {'curve':'linear'}}}%%\n${body}`;
    const result = applyDiagramPatch(source, { theme: "forest" });
    expect(result.source).toContain("%%{init");
    expect(theme(result.source)).toBe("forest");
  });

  it("does not move the directive for a change that is not the theme", () => {
    const source = `%%{init: {'theme':'dark'}}%%\n${body}`;
    const result = applyDiagramPatch(source, { title: "Core" });
    expect(result.source).toContain("%%{init");
  });
});

describe("the look: neo warning (#919)", () => {
  it("names neo-dark, the theme drawn on the dark app default, when no theme is set", () => {
    expect(lookWarnings(`---\nconfig:\n  look: neo\n---\n${body}`)).toEqual([
      "Mermaid 13 has no neo look. NerdGram draws this file with the neo-dark theme. Set theme: neo-dark and remove look: neo to keep that picture.",
    ]);
  });

  it("names the file's own theme when it sets one", () => {
    expect(lookWarnings(`---\nconfig:\n  look: neo\n  theme: forest\n---\n${body}`)).toEqual([
      "Mermaid 13 has no neo look, so this file draws with its forest theme. Remove look: neo.",
    ]);
    expect(lookWarnings(`---\nconfig:\n  look: neo\n---\n%%{init: {'theme':'dark'}}%%\n${body}`)).toEqual([
      "Mermaid 13 has no neo look, so this file draws with its dark theme. Remove look: neo.",
    ]);
  });
});

describe("a Mermaid 12 preset with look: neo (#919)", () => {
  it("applies as the neo-dark theme with no look when the preset has no theme", () => {
    const style = { ...emptyStyle(), look: "neo" };
    const result = applyStyleToSource(body, style);
    expect(result.ok).toBe(true);
    const parsed = parseDiagram(result.source);
    expect(parsed.look).toBeNull();
    expect(parsed.theme).toBe("neo-dark");
    expect(lookWarnings(result.source)).toEqual([]);
  });

  it("keeps the preset's own theme and drops the look", () => {
    const style = { ...emptyStyle(), look: "neo", theme: "forest" };
    expect(withoutNeoLook(style)).toMatchObject({ theme: "forest", look: null });
    const parsed = parseDiagram(applyStyleToSource(`---\nconfig:\n  look: neo\n---\n${body}`, style).source);
    expect(parsed.look).toBeNull();
    expect(parsed.theme).toBe("forest");
  });

  it("previews the change Apply makes", () => {
    const changes = styleChanges(parseDiagram(body), { ...emptyStyle(), look: "neo" });
    expect(changes).toEqual([{ field: "theme", label: "Theme", before: "default", after: "neo-dark" }]);
  });

  it("leaves other presets as they are", () => {
    const style = { ...emptyStyle(), look: "handDrawn", theme: "classic" };
    expect(withoutNeoLook(style)).toBe(style);
  });
});
