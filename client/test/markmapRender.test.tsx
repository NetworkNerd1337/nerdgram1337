/**
 * @vitest-environment happy-dom
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Transformer } from "markmap-lib/no-plugins";
import { Markmap } from "markmap-view";
import { inlineThemeColors } from "../src/lib/configMapTheme";

describe("markmap renders without a remote loader", () => {
  beforeAll(() => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const list = node.transform?.baseVal;
    const proto = list ? Object.getPrototypeOf(list) : null;
    if (proto && typeof proto.consolidate !== "function") proto.consolidate = () => null;
  });

  it("draws the real tree, including a cable-style hierarchy", () => {
    const transformer = new Transformer([]);
    const configs = [
      "# Interfaces\n## GigabitEthernet0/0\n### ip address 192.0.2.1",
      "# Cable plant\n## IDF1\n### PP1\n#### 1 — C-1",
    ];
    for (const markdown of configs) {
      const { root } = transformer.transform(markdown);
      const title = markdown.split("\n")[0]?.replace(/^#+\s*/, "") ?? "";
      expect(root.content.length).toBeGreaterThan(0);
      expect(title.length).toBeGreaterThan(0);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "800");
      svg.setAttribute("height", "600");
      document.body.appendChild(svg);
      const map = Markmap.create(svg, { embedGlobalCSS: false, duration: 0, autoFit: false }, root);
      expect(svg.textContent).toContain(title);
      expect(svg.innerHTML.length).toBeGreaterThan(20);
      expect(svg.querySelector("circle")).toBeTruthy();
      const exported = inlineThemeColors(svg.outerHTML);
      expect(exported).not.toMatch(/fill="var\(--/);
      expect(exported).not.toContain("var(--markmap-circle-open-bg)");
      map.destroy();
      svg.remove();
    }
  });
});
