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
});
