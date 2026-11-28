/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { importDiagramData } from "../../server/src/diagramData.ts";
import { parseElementTags } from "../../server/src/diagramLayers.ts";
import { TracePathPanel } from "../src/components/TracePathPanel";

const routeFile = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/samples/routes/cisco-ios-routes.route"),
  "utf8",
);

const routeHeader = `---
nerdgram:
  source:
    file: campus.route
    format: route
    shape: graph
    mapping: {}
    direction: LR
    grouping: true
---
`;

describe("trace path", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    localStorage.clear();
  });

  function render(source: string, edges?: { from: string; to: string }[], routeText?: string) {
    host = document.createElement("div");
    document.body.appendChild(host);
    const preview = document.createElement("div");
    preview.innerHTML = `
      <g class="node" id="r-flowchart-A-0"></g>
      <g class="node" id="r-flowchart-B-0"></g>
      <g class="node" id="r-flowchart-access-sw-0"></g>
      <g class="node" id="r-flowchart-core-rtr-0"></g>
      <path id="r-L_A_B_0"></path>
      <path id="r-L_access-sw_core-rtr_0"></path>
    `;
    host.appendChild(preview);
    const mount = document.createElement("div");
    host.appendChild(mount);
    root = createRoot(mount);
    act(() => {
      root?.render(
        <TracePathPanel
          source={source}
          path="Lab/One.mmd"
          previewRef={{ current: preview }}
          svgMark=""
          routeText={routeText}
          edges={edges}
        />,
      );
    });
  }

  function clickText(text: string) {
    const button = [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent?.trim() === text || item.textContent?.startsWith(text));
    act(() => button?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  }

  function type(label: string, value: string) {
    const input = host?.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement | null;
    if (!input) throw new Error(`missing ${label}`);
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function waitForNode(id: string) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const ready = [...(host?.querySelectorAll("button") ?? [])].some((item) => item.textContent?.includes(id));
      if (ready) return;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
    throw new Error(`node ${id} was not listed`);
  }

  async function pick(label: string, id: string) {
    await waitForNode(id);
    type(label, id);
    const button = [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent?.includes(id));
    await act(async () => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  it("uses the links when the nodes are missing from the routing data", async () => {
    const source = `${routeHeader}flowchart LR\n  A[A]\n  B[B]\n  A --> B\n`;
    render(source, [{ from: "A", to: "B" }], routeFile);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "B");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector(".trace-result")?.textContent).toMatch(/Drawn from the links/);
    expect(source).toBe(`${routeHeader}flowchart LR\n  A[A]\n  B[B]\n  A --> B\n`);
  });

  it("does not fall back to links when routing has no route", async () => {
    const source = `${routeHeader}flowchart LR\n  access-sw[access-sw]\n  core-rtr[core-rtr]\n  access-sw --> core-rtr\n`;
    render(source, [{ from: "access-sw", to: "core-rtr" }], routeFile);
    clickText("Trace path");
    await pick("From", "access-sw");
    await pick("To", "core-rtr");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const text = host?.querySelector(".trace-result")?.textContent ?? "";
    expect(text).toMatch(/No route to 10\.1\.0\.1/);
    expect(text).not.toMatch(/Drawn from the links/);
    expect(host?.querySelector("#r-L_access-sw_core-rtr_0")?.classList.contains("is-traced")).toBe(false);
    expect(host?.querySelector("#r-flowchart-access-sw-0")?.classList.contains("is-traced")).toBe(true);
  });

  it("highlights the link path and clears it without changing the file", async () => {
    const source = "flowchart LR\n  A[Access]\n  B[Border]\n  A --> B\n";
    render(source, [{ from: "A", to: "B" }]);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "B");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector("#r-flowchart-A-0")?.classList.contains("is-traced")).toBe(true);
    expect(host?.querySelector("#r-L_A_B_0")?.classList.contains("is-traced")).toBe(true);
    expect(host?.querySelector(".trace-result")?.textContent).toContain("Access (A)");
    expect(host?.querySelector(".trace-result")?.textContent).toContain("Border (B)");
    clickText("Clear");
    expect(host?.querySelector(".is-traced")).toBeNull();
    expect(host?.querySelector(".is-untraced")).toBeNull();
    expect(source).toBe("flowchart LR\n  A[Access]\n  B[Border]\n  A --> B\n");
  });

  it("follows only the links the chosen layer view shows", async () => {
    const source = `---
nerdgram:
  layers: true
---
flowchart LR
  A[A]
  B[B]
  C[C]
  A --> C
  A --> B
  B --> C
%% nerdgram:tag A l2
%% nerdgram:tag B l2
%% nerdgram:tag A>B#0 l2
%% nerdgram:tag B>C#0 l2
`;
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab/One.mmd": "l2" }));
    const edges = [
      { from: "A", to: "C" },
      { from: "A", to: "B" },
      { from: "B", to: "C" },
    ];
    render(source, edges);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "C");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const text = host?.querySelector(".trace-result")?.textContent ?? "";
    expect(text).toMatch(/Drawn from the links/);
    expect(text).toContain("B (B)");
    expect(text.indexOf("B (B)")).toBeGreaterThan(text.indexOf("A (A)"));
    expect(text.indexOf("C (C)")).toBeGreaterThan(text.indexOf("B (B)"));
  });

  it("traces a chained flowchart through every node Mermaid parsed", async () => {
    const source = `---
nerdgram:
  layers: true
---
flowchart LR
  A --> B --> C
%% nerdgram:tag A l2
%% nerdgram:tag B l2
%% nerdgram:tag C l2
`;
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab/One.mmd": "l2" }));
    render(source);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "C");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const text = host?.querySelector(".trace-result")?.textContent ?? "";
    expect(text).toMatch(/Drawn from the links/);
    expect(text).toContain("B (B)");
    expect(text.indexOf("C (C)")).toBeGreaterThan(text.indexOf("B (B)"));
  });

  it("uses every link when the layer choice is All or layers are off", async () => {
    const body = `flowchart LR
  A --> C
  A --> B --> C
%% nerdgram:tag A l2
%% nerdgram:tag B l2
%% nerdgram:tag B>C#0 l2
`;
    const layered = `---
nerdgram:
  layers: true
---
${body}`;
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab/One.mmd": "all" }));
    render(layered);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "C");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const allText = host?.querySelector(".trace-result")?.textContent ?? "";
    expect(allText).toMatch(/Drawn from the links/);
    expect(allText).not.toContain("B (B)");

    act(() => root?.unmount());
    host?.remove();
    render(body);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "C");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const offText = host?.querySelector(".trace-result")?.textContent ?? "";
    expect(offText).toMatch(/Drawn from the links/);
    expect(offText).not.toContain("B (B)");
  });

  it("traces L3 on the generated campus diagram without an L2-only cable", async () => {
    const text = readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/samples/network/campus.network.json"),
      "utf8",
    );
    const generated = importDiagramData({ text, format: "network", view: "layered", sourceFile: "campus.network.json" });
    expect(generated.errors).toEqual([]);
    const tags = parseElementTags(generated.mermaid);
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab/One.mmd": "l3" }));
    render(generated.mermaid);
    clickText("Trace path");
    await pick("From", "access-a");
    await pick("To", "access-b");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const items = [...(host?.querySelectorAll(".trace-result li") ?? [])].map((item) => item.textContent ?? "");
    const ids = items.map((item) => /\(([^)]+)\)/.exec(item)?.[1] ?? "");
    expect(host?.querySelector(".trace-result")?.textContent).toMatch(/Drawn from the links/);
    expect(ids[0]).toBe("access-a");
    expect(ids.at(-1)).toBe("access-b");
    expect(ids.length).toBeGreaterThan(2);
    for (let index = 1; index < ids.length; index += 1) {
      const left = ids[index - 1] ?? "";
      const right = ids[index] ?? "";
      const carried = [...tags.links.entries()].some(
        ([key, list]) =>
          list.includes("l3") && (key.startsWith(`${left}>${right}#`) || key.startsWith(`${right}>${left}#`)),
      );
      expect(carried).toBe(true);
    }
  });
});
