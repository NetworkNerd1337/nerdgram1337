/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { templateSingleIdf } from "../../server/src/cableMap/grid.ts";
import { buildShareHtml } from "../../server/src/shareHtml.ts";
import { cableShareHtml } from "../src/lib/shareCable";
import { shareDownloadName } from "../src/lib/shareDiagram";

describe("cable map share html", () => {
  it("writes the title, description, both views, and the schedule, with a safe name", () => {
    const doc = templateSingleIdf();
    doc.name = "Lab / North";
    const { html, filename } = cableShareHtml(doc, {
      description: "Closet & core",
      background: "#333333",
      foreground: "#f4f6f8",
    });
    expect(filename).toBe("Lab - North.html");
    expect(shareDownloadName("Lab / North")).toBe("Lab - North.html");
    expect(html).toContain("Lab / North");
    expect(html).toContain("Closet &amp; core");
    expect(html).toContain("<h2>Grid</h2>");
    expect(html).toContain("<h2>Rack</h2>");
    expect(html).toContain("<h2>Schedule</h2>");
    expect(html).toContain("<th>Cable ID</th>");
    expect(html).toContain(doc.runs[0]?.label ?? "missing");
    expect(html).toContain("<svg");
    expect(html).toContain("background: #333333");
    expect(html).toContain("color: #f4f6f8");
    expect(html.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/\b(?:src|href)\s*=\s*["']https?:/i);
    expect(html).not.toContain("@import");
    expect(html.toLowerCase()).not.toContain("<script");
    expect(html).not.toContain("var(--");

    const diagram = buildShareHtml({
      title: "Only",
      description: "A diagram",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>`,
    });
    expect(diagram).toContain("Drag to pan");
    expect(diagram).toContain("A diagram");
    expect(diagram).not.toContain("<table");
    expect(diagram).not.toContain("<h2>");
  });
});