/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LinksPanel } from "../src/components/LinksPanel";

describe("Links panel", () => {
  it("lists outgoing links and backlinks in this library", () => {
    const html = renderToStaticMarkup(
      createElement(LinksPanel, {
        currentPath: "WAN.mmd",
        knownPaths: ["WAN.mmd", "Sites/Atlanta.mmd"],
        linksTo: [
          { path: "Sites/Atlanta.mmd", label: "Atlanta", target: "Sites/Atlanta.mmd", line: 3 },
          { path: null, label: "Missing.mmd", target: "Missing.mmd", broken: true, line: 4 },
        ],
        linkedFrom: [{ path: "Campus.mmd", label: "Campus" }],
        onClose: () => undefined,
      }),
    );
    expect(html).toContain("Links to");
    expect(html).toContain("Linked from");
    expect(html).toContain("Links work between diagrams in the same library.");
    expect(html).toContain("Opens Atlanta (in this library)");
    expect(html).toContain("isn&#x27;t in this library.");
    expect(html).toContain("Campus");
    expect(html).toContain("link-row is-unavailable");
    expect(html).toContain("link-row-note");
  });
});
