/**
 * @vitest-environment happy-dom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { DiagramToolsMenu } from "../src/components/DiagramToolsMenu";
import { ExportFormatMenu } from "../src/components/LabExportGroup";
import { applySvgTitles, TITLE_MARK } from "../src/lib/svgTitles";
import { WRITE_LABELS_CONFIRM } from "../src/lib/writeLabelsText";

const flowchart = "---\nnerdgram:\n  ipLabels: true\n---\nflowchart LR\n  A[Core] --> B[Access]\n";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
}

function click(element: Element | null | undefined) {
  if (!element) throw new Error("missing element");
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function button(name: string): HTMLButtonElement {
  const found = [...(host?.querySelectorAll("button") ?? [])].find((entry) => entry.textContent === name);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`missing ${name}`);
  return found;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

describe("SVG hover titles", () => {
  it("adds a title to each tagged node, link path, and link label, and replaces them on the next pass", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML = `
      <g class="node" id="r-flowchart-A-0"><rect></rect></g>
      <g class="node" id="r-flowchart-AB-0"><rect></rect></g>
      <path id="r-L_A_B_0"></path>
      <g class="edgeLabel"><g class="label" data-id="r-L_A_B_0"></g></g>
    `;
    applySvgTitles(svg, {
      nodes: new Map([["A", ["VLAN 10 · Users", "VRF: CORP"]]]),
      links: new Map([["A>B#0", ["Cable B1-02 <x>"]]]),
    });
    const node = svg.querySelector("#r-flowchart-A-0");
    expect(node?.firstElementChild?.tagName.toLowerCase()).toBe("title");
    expect(node?.querySelector("title")?.textContent).toBe("VLAN 10 · Users\nVRF: CORP");
    expect(svg.querySelector("#r-flowchart-AB-0 title")).toBeNull();
    expect(svg.querySelector("#r-L_A_B_0 title")?.textContent).toBe("Cable B1-02 <x>");
    expect(svg.querySelector(".edgeLabel > title")?.textContent).toBe("Cable B1-02 <x>");
    expect(svg.querySelectorAll(`title[${TITLE_MARK}]`)).toHaveLength(3);

    applySvgTitles(svg, { nodes: new Map([["A", ["VLAN 20"]]]), links: new Map() });
    expect(svg.querySelectorAll("title")).toHaveLength(1);
    expect(svg.querySelector("#r-flowchart-A-0 title")?.textContent).toBe("VLAN 20");
  });
});

describe("Write labels into file", () => {
  it("confirms in general, plain words and names both ways back", () => {
    const { title, message, confirmLabel } = WRITE_LABELS_CONFIRM;
    expect(title).toBe("Write labels into file");
    expect(confirmLabel).toBe("Write labels");
    // General: no list of label kinds, and no internal detail about settings.
    expect(message).not.toMatch(/IP, cable, and circuit/);
    expect(message).not.toMatch(/settings/);
    expect(message).toContain("any Mermaid viewer");
    expect(message).toContain("edit them by hand");
    expect(message).toContain("Links, layers, and tags stay");
    expect(message).toContain("Undo");
    expect(message).toContain("Version history");
    expect(message.endsWith("…")).toBe(false);
  });

  it("shows in Diagram tools only with a handler, and waits for linked documents", () => {
    const calls: number[] = [];
    const tools = (ready: boolean, handler?: () => void) => (
      <DiagramToolsMenu
        source={flowchart}
        path="Welcome.mmd"
        readOnly={false}
        loaded
        previewRef={{ current: null }}
        svgMark=""
        onSource={() => undefined}
        onSuggest={() => undefined}
        onLink={() => undefined}
        onLinks={() => undefined}
        onWriteLabels={handler}
        writeLabelsReady={ready}
      />
    );
    mount(tools(false, () => calls.push(1)));
    click(button("Diagram tools"));
    const waiting = host?.querySelector('[data-testid="write-labels"]');
    expect(waiting?.hasAttribute("disabled")).toBe(true);
    expect(waiting?.getAttribute("title")).toBe("Linked documents are still loading");

    act(() => root?.render(tools(true, () => calls.push(1))));
    click(host?.querySelector('[data-testid="write-labels"]'));
    expect(calls).toEqual([1]);

    act(() => root?.render(tools(true)));
    click(button("Diagram tools"));
    expect(host?.querySelector('[data-testid="write-labels"]')).toBeNull();
  });

  it("adds Mermaid with labels to Export only with a handler", () => {
    const calls: number[] = [];
    const menu = (handler?: () => void) => (
      <ExportFormatMenu exporters={[]} enabled onImage={() => undefined} onLab={() => undefined} onMermaidLabels={handler} />
    );
    mount(menu());
    click(button("Export"));
    expect(host?.querySelector('[data-testid="export-mermaid-labels"]')).toBeNull();
    act(() => root?.render(menu(() => calls.push(1))));
    const entry = host?.querySelector('[data-testid="export-mermaid-labels"]');
    expect(entry?.textContent).toBe("Mermaid with labels (.mmd)");
    click(entry);
    expect(calls).toEqual([1]);
  });
});
