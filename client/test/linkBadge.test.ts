/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applyLinkBadges } from "../src/lib/linkBadge";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");

describe("link badges", () => {
  it("marks a node whose click stays inside the library", () => {
    const host = document.createElement("div");
    host.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg"><g class="node" id="flowchart-Atlanta-0"></g><g class="node" id="flowchart-Core-0"></g></svg>';
    const svg = host.querySelector("svg");
    if (!(svg instanceof SVGSVGElement)) throw new Error("svg missing");
    applyLinkBadges(
      svg,
      'flowchart LR\n  Atlanta[Atlanta]\n  Core[Core]\n  click Atlanta "Sites/Atlanta.mmd" "Open Atlanta"\n  click Core "https://example.com"\n',
      "WAN.mmd",
      ["WAN.mmd", "Sites/Atlanta.mmd"],
    );
    const open = host.querySelector('.nerdgram-link-badge[data-state="open"]');
    const closed = host.querySelector('.nerdgram-link-badge[data-state="unavailable"]');
    expect(open?.getAttribute("data-node")).toBe("Atlanta");
    expect(open?.querySelector("title")?.textContent).toBe("Opens Atlanta (in this library)");
    expect(host.querySelector("#flowchart-Atlanta-0 .nerdgram-link-tip")?.textContent).toBe(
      "Opens Atlanta (in this library)",
    );
    expect(closed?.getAttribute("data-node")).toBe("Core");
    expect(closed?.querySelector("title")?.textContent).toMatch(/outside this library/);

    applyLinkBadges(
      svg,
      'flowchart LR\n  click Atlanta "Missing.mmd"\n  click Core "/etc/passwd.mmd"\n',
      "WAN.mmd",
      ["WAN.mmd", "Sites/Atlanta.mmd"],
    );
    const marks = [...host.querySelectorAll(".nerdgram-link-badge")];
    expect(marks.every((mark) => mark.getAttribute("data-state") === "unavailable")).toBe(true);
    expect(host.textContent).toContain("Missing.mmd isn't in this library.");
    expect(host.textContent).toMatch(/outside this library/);
  });

  it("keeps the mark on theme colors when mermaid styles the node", () => {
    const start = css.indexOf("svg .node .nerdgram-link-badge > circle");
    const rules = css.slice(start, css.indexOf(".drill-trail {", start));
    expect(rules).toContain("!important");
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba?\(|--panel/);
    const style = document.createElement("style");
    style.textContent = `
      :root { --accent: #2f6f8f; --bg: #f3f6f4; --bg-elevated: #ffffff; --bg-muted: #e8eeea; --ink-soft: #5a675f; }
      #diagram .node circle, #diagram .node path { fill: #1f2020; stroke: #cccccc; }
      ${rules}
    `;
    document.head.append(style);
    const host = document.createElement("div");
    host.innerHTML = '<svg id="diagram"><g class="node" id="flowchart-Atlanta-0"></g></svg>';
    document.body.append(host);
    const svg = host.querySelector("svg");
    if (!(svg instanceof SVGSVGElement)) throw new Error("svg missing");
    applyLinkBadges(svg, 'flowchart LR\n  click Atlanta "Sites/Atlanta.mmd"\n', "WAN.mmd", ["Sites/Atlanta.mmd"]);
    const circle = host.querySelector(".nerdgram-link-badge circle");
    const icon = host.querySelector(".nerdgram-link-badge path");
    if (!(circle instanceof Element) || !(icon instanceof Element)) throw new Error("badge missing");
    expect(getComputedStyle(circle).fill).not.toMatch(/1f2020|31,\s*32,\s*32/i);
    expect(getComputedStyle(circle).fill).toMatch(/2f6f8f|47,\s*111,\s*143/i);
    expect(getComputedStyle(icon).stroke).toMatch(/f3f6f4|243,\s*246,\s*244/i);
    style.remove();
    host.remove();
  });

  it("keeps the icon at least 3:1 on the badge in light and dark", () => {
    function contrast(foreground: string, background: string): number {
      const lum = (value: string) => {
        const channels = [1, 3, 5].map((start) => {
          const scaled = Number.parseInt(value.slice(start, start + 2), 16) / 255;
          return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      const [hi, lo] = [lum(foreground), lum(background)].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    }
    function tokens(selector: string): Record<string, string> {
      const start = css.indexOf(selector);
      const block = css.slice(start, css.indexOf("}", start));
      return Object.fromEntries(
        [...block.matchAll(/(--[a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((match) => [match[1], match[2]]),
      );
    }
    expect(css).toMatch(/\.link-tree-item:hover\s*\{[^}]*color-mix\(in srgb, var\(--accent\) 8%/);
    for (const theme of [tokens(":root {"), tokens('html[data-theme="dark"]')]) {
      expect(contrast(theme["--bg"], theme["--accent"])).toBeGreaterThanOrEqual(3);
      expect(contrast(theme["--ink-soft"], theme["--bg-muted"])).toBeGreaterThanOrEqual(3);
    }
  });
});
