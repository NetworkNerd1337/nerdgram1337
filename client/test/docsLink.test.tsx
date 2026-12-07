/**
 * @vitest-environment happy-dom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockHappyFetch } from "./mockHappyFetch";
import { LayerControls } from "../src/components/LayerControls";
import { LinkNodeDialog } from "../src/components/LinkNodeDialog";
import { applyDiagramPatch } from "../src/lib/frontMatter";

const LAYERS = "/docs/docs/features.md#layered-views";
const LINKS = "/docs/docs/features.md#linked-diagrams";

describe("docs links", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    mockHappyFetch();
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    localStorage.clear();
  });

  function mount(node: ReactNode) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(node);
    });
  }

  it("renders the layers help link with the shared class and the layers section", () => {
    const turnedOn = applyDiagramPatch("flowchart LR\n  A[A] --> B[B]\n", { layers: true });
    if (!turnedOn.ok) throw new Error(turnedOn.error);
    const preview = document.createElement("div");
    mount(
      <LayerControls
        source={turnedOn.source}
        path="Lab/One.mmd"
        readOnly={false}
        previewRef={{ current: preview }}
        svgMark=""
        onSource={() => undefined}
      />,
    );
    const link = host?.querySelector("a.docs-link");
    expect(link?.textContent).toContain("Learn about layers");
    expect(link?.getAttribute("href")).toBe(LAYERS);
    expect(link?.getAttribute("role")).toBeNull();
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener");
    expect(link?.querySelector("svg")).toBeNull();
  });

  it("renders the link-to-diagram help link on the linked diagrams section", () => {
    mount(
      <LinkNodeDialog
        nodeId="Atlanta"
        paths={["WAN.mmd", "Sites/Atlanta.mmd"]}
        currentPath="WAN.mmd"
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    const link = [...(host?.querySelectorAll("a.docs-link") ?? [])].find((item) => item.textContent?.includes("Learn about linked diagrams"));
    expect(link?.getAttribute("href")).toBe(LINKS);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener");
    expect(link?.className).toContain("docs-link");
  });
});
