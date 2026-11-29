/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LinkNodeDialog } from "../src/components/LinkNodeDialog";

describe("Link to diagram picker", () => {
  it("says the list is this library", () => {
    const html = renderToStaticMarkup(
      createElement(LinkNodeDialog, {
        nodeId: "Atlanta",
        paths: ["WAN.mmd", "Sites/Atlanta.mmd"],
        currentPath: "WAN.mmd",
        libraryPath: "/data/diagrams",
        onClose: () => undefined,
        onConfirm: () => undefined,
      }),
    );
    expect(html).toContain("Diagrams in this library");
    expect(html).toContain("/data/diagrams");
    expect(html).toContain("Links work between diagrams in the same library.");
    expect(html).not.toContain("error-banner");
  });
});
