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
});
