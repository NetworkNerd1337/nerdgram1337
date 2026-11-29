import { describe, expect, it } from "vitest";
import { buildShareHtml, sanitizeShareSvg } from "../src/shareHtml.js";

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
  });

  it("omits an empty description and returns nothing for a string that is not SVG", () => {
    const html = buildShareHtml({ title: "Only", svg: "not a picture" });
    expect(html).not.toContain("<p></p>");
    expect(html.match(/<p>/g)).toHaveLength(1);
    expect(sanitizeShareSvg("nope")).toBe("");
  });
});
