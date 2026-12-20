import { describe, expect, it } from "vitest";
import { buildShareHtml, fitShareView, sanitizeShareSvg, shareForeground, sharePageBackground } from "../src/shareHtml.js";

describe("share html", () => {
  it("escapes the title and drops script, event handlers, and remote URLs from the SVG", () => {
    const html = buildShareHtml({
      title: `Campus <script>alert(1)</script>`,
      description: `Edge & "core"`,
      svg: `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10" onload="alert(1)"/><a href="https://example.test/x"><text>Core</text></a></svg>`,
    });
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Campus &lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("Edge &amp; &quot;core&quot;");
    expect(html).toContain("<rect");
    expect(html).toContain(">Core</text>");
    const svg = html.slice(html.indexOf("<svg"), html.lastIndexOf("</svg>") + "</svg>".length);
    expect(svg.toLowerCase()).not.toContain("<script");
    expect(svg).not.toContain("onload");
    expect(svg).not.toContain("https://example.test");
    expect(svg).toContain('href="#"');
    expect(html).not.toContain("fetch(");
    expect(html).not.toContain("XMLHttpRequest");
    expect(html).toContain("Drag to pan");
    expect(html).toContain("press 0 to fit");
    expect(html).toContain("dblclick");
    expect(html).toContain('event.key === "0"');
    expect(html).toContain("max-width: none");
  });

  it("drops remote css, unquoted script urls, slash event handlers, and animation elements", () => {
    const html = buildShareHtml({
      title: "Campus",
      svg: [
        "<svg xmlns=\"http://www.w3.org/2000/svg\">",
        "<style>@import url(https://evil.example/a.css); rect { fill: url(https://evil.example/p.png); fill: url(vbscript:msgbox(1)); } .ok { fill: url(#shade); }</style>",
        "<rect style=\"fill: url(https://evil.example/q.png)\" width=\"4\" height=\"4\"/>",
        "<rect/onload=alert(1) width=\"2\" height=\"2\"/>",
        "<a href=\"vbscript:msgbox(1)\"><text>Kept</text></a>",
        "<a href=javascript:alert(1)><text>Core Switch</text></a>",
        "<a xlink:href=https://evil.example/r><text>Edge Routers</text></a>",
        "<animate attributeName=\"href\" values=\"https://evil.example/s\"/>",
        "<set attributeName=\"onload\" to=\"alert(1)\"/>",
        "<animateTransform attributeName=\"href\" to=\"https://evil.example/t\"/>",
        "</svg>",
      ].join(""),
    });
    expect(html).toContain("Core Switch");
    expect(html).toContain("Edge Routers");
    expect(html).not.toContain("https://evil.example");
    expect(html).not.toContain("@import");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("vbscript:");
    expect(html).not.toContain("onload");
    expect(html.toLowerCase()).not.toContain("<animate");
    expect(html.toLowerCase()).not.toContain("<set");
    expect(html.toLowerCase()).not.toContain("<animatetransform");
    expect(html).toContain("url(#shade)");
    expect(html).toContain("href=#");
    expect(html).toContain("xlink:href=#");
  });

  it("omits an empty description and returns nothing for a string that is not SVG", () => {
    const html = buildShareHtml({ title: "Only", svg: "not a picture" });
    expect(html).not.toContain("<p></p>");
    expect(html.match(/<p>/g)).toHaveLength(1);
    expect(sanitizeShareSvg("nope")).toBe("");
  });

  it("keeps a light page unless a dark theme background is passed", () => {
    const light = buildShareHtml({
      title: "Share",
      svg: `<svg xmlns="http://www.w3.org/2000/svg"><style>.edge { stroke: lightgrey; }</style></svg>`,
    });
    expect(light).toContain("background: #f4f6f8");
    expect(light).toContain("color: #1b1e27");
    const dark = buildShareHtml({
      title: "Share",
      svg: `<svg xmlns="http://www.w3.org/2000/svg"><style>.edge { stroke: lightgrey; }</style></svg>`,
      background: "#333333",
      foreground: shareForeground("#333333"),
    });
    expect(dark).toContain("background: #333333");
    expect(dark).toContain("color: #f4f6f8");
    expect(dark).not.toContain("background: #f4f6f8");
  });

  it("uses the theme page color, including a hex theme variable, and not an edge-label chip", () => {
    expect(sharePageBackground("classic-dark")).toBe("#333333");
    expect(sharePageBackground("dark")).toBe("#13141f");
    expect(sharePageBackground("my-dark-pack")).toBe("#333333");
    expect(sharePageBackground("forest")).toBe("#ffffff");
    expect(sharePageBackground(undefined)).toBe("#ffffff");
    expect(sharePageBackground("dark", { background: "#112233" })).toBe("#112233");
    expect(sharePageBackground("classic-dark", { background: "hsl(0, 0%, 34.4%)" })).toBe("#333333");
  });

  it("fits wide, tall, and small diagrams inside the window and centres both axes", () => {
    const html = buildShareHtml({
      title: "Share",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 744 58"></svg>`,
    });
    expect(html).toContain('svg.setAttribute("width"');
    expect(html).toContain("svg.style.width");
    expect(html).toContain("Math.max(0.2, next)");
    expect(html).not.toContain("Math.max(0.2, raw)");
    expect(html).toContain("flex-direction: column");
    expect(html).toContain("flex: 1");
    expect(html).toContain("min-height: 0");
    expect(html).not.toContain("calc(100% - 72px)");

    const cases = [
      { viewWidth: 1440, viewHeight: 900, contentWidth: 744, contentHeight: 58 },
      { viewWidth: 1440, viewHeight: 900, contentWidth: 120, contentHeight: 7097 },
      { viewWidth: 1440, viewHeight: 900, contentWidth: 80, contentHeight: 40 },
    ];
    for (const item of cases) {
      const fitted = fitShareView(item);
      const width = item.contentWidth * fitted.scale;
      const height = item.contentHeight * fitted.scale;
      expect(fitted.scale).toBeGreaterThan(0);
      expect(fitted.scale).toBeLessThanOrEqual(8);
      expect(fitted.x).toBeGreaterThanOrEqual(-1e-6);
      expect(fitted.y).toBeGreaterThanOrEqual(-1e-6);
      expect(fitted.x + width).toBeLessThanOrEqual(item.viewWidth + 1e-6);
      expect(fitted.y + height).toBeLessThanOrEqual(item.viewHeight + 1e-6);
      expect(fitted.x).toBeCloseTo((item.viewWidth - width) / 2, 5);
      expect(fitted.y).toBeCloseTo((item.viewHeight - height) / 2, 5);
    }
    const tall = fitShareView({ viewWidth: 1440, viewHeight: 900, contentWidth: 120, contentHeight: 7097 });
    expect(tall.scale).toBeLessThan(0.2);
    expect(tall.scale).toBeCloseTo(900 / 7097, 5);
  });

  it("adds cable map sections without changing a diagram page", () => {
    const diagram = buildShareHtml({
      title: "Only",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>`,
    });
    expect(diagram).toContain("Drag to pan");
    expect(diagram).not.toContain("<table");
    expect(diagram).not.toContain("<h2>");
    const cable = buildShareHtml({
      title: "Lab <map>",
      description: `Closet & "core"`,
      svg: "",
      background: "#333333",
      foreground: shareForeground("#333333"),
      sections: [
        {
          heading: "Grid",
          svg: `<svg xmlns="http://www.w3.org/2000/svg"><a href="https://evil.example/x"><text>Grid</text></a></svg>`,
        },
        { heading: "Rack", svg: `<svg xmlns="http://www.w3.org/2000/svg"><text>Rack</text></svg>` },
        { heading: "Schedule", table: [["Cable ID", "Notes"], ["A-1", "Home run"]] },
      ],
    });
    expect(cable).toContain("Lab &lt;map&gt;");
    expect(cable).toContain("Closet &amp; &quot;core&quot;");
    expect(cable).toContain("<h2>Grid</h2>");
    expect(cable).toContain("<h2>Rack</h2>");
    expect(cable).toContain("<h2>Schedule</h2>");
    expect(cable).toContain("<th>Cable ID</th>");
    expect(cable).toContain("<td>A-1</td>");
    expect(cable).toContain(">Grid</text>");
    expect(cable).toContain(">Rack</text>");
    expect(cable).toContain("background: #333333");
    expect(cable).toContain("color: #f4f6f8");
    expect(cable).not.toContain("https://evil.example");
    expect(cable).not.toContain("@import");
    expect(cable.toLowerCase()).not.toContain("<script");
    expect(cable).not.toContain("Drag to pan");
    expect(diagram).toContain("Drag to pan");
  });
});
