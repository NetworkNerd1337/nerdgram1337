/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DiagramInfoPanel } from "../src/components/DiagramInfoPanel";

const BODY = "flowchart LR\n  A --> B\n";

describe("Diagram info Mermaid 13 menus", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
  });

  async function render(source: string) {
    await act(async () => {
      root?.render(
        createElement(DiagramInfoPanel, {
          source,
          fileName: "Edge.mmd",
          readOnly: false,
          onChange: () => undefined,
          onClose: () => undefined,
        }),
      );
    });
  }

  function select(label: string): HTMLSelectElement {
    const element = document.querySelector(`select[aria-label="${label}"]`);
    if (!(element instanceof HTMLSelectElement)) throw new Error(`${label} select missing`);
    return element;
  }

  it("names a file's Mermaid 12 look and layout instead of showing the raw value", async () => {
    await render(`---\nconfig:\n  look: neo\n  layout: dagre\n---\n${BODY}`);
    const look = select("Look");
    expect(look.value).toBe("neo");
    expect(look.selectedOptions[0]?.textContent).toBe("Neo (Mermaid 12)");
    const layout = select("Layout");
    expect(layout.value).toBe("dagre");
    expect(layout.selectedOptions[0]?.textContent).toBe("Layered (dagre)");
    expect(select("Theme").options[0]?.textContent).toBe("App default (classic dark)");
  });

  it("offers the Mermaid 13 themes and layouts, and no Theme CSS box", async () => {
    await render(BODY);
    const themes = [...select("Theme").options].map((option) => option.value);
    expect(themes).toEqual(expect.arrayContaining(["classic", "classic-dark", "auto", "neo-dark"]));
    const layouts = [...select("Layout").options].map((option) => option.value);
    expect(layouts).toEqual(["", "layered", "elk", "elk.stress", "elk.force", "elk.mrtree", "elk.radial", "grid", "tidy-tree"]);
    expect([...select("Look").options].map((option) => option.value)).toEqual(["", "classic", "handDrawn"]);
    expect(document.body.textContent).not.toMatch(/Theme CSS/);
  });
});
