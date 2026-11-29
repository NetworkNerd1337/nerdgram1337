/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { applyLinkBadges } from "../src/lib/linkBadge";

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
    );
    const badges = [...host.querySelectorAll(".nerdgram-link-badge")];
    expect(badges).toHaveLength(1);
    expect(badges[0]?.getAttribute("data-node")).toBe("Atlanta");
    expect(badges[0]?.querySelector("title")?.textContent).toBe("Linked diagram");

    applyLinkBadges(svg, 'flowchart LR\n  click Atlanta "/Sites/Atlanta.mmd"\n  click Core "javascript:alert(1)"\n', "WAN.mmd");
    expect(host.querySelector(".nerdgram-link-badge")).toBeNull();
  });
});
