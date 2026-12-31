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
import { collectCommands, EMPTY_COMMAND_HOST, type CommandContext } from "../src/lib/commands";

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
      <g class="node" id="r-flowchart-inet-0"></g>
      <g class="node" id="r-flowchart-fw-0"></g>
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
      if (host?.querySelector(`[data-node-id="${CSS.escape(id)}"]`)) return;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
    throw new Error(`node ${id} was not listed`);
  }

  async function pick(label: string, id: string) {
    await waitForNode(id);
    type(label, id);
    const button = host?.querySelector(`[data-node-id="${CSS.escape(id)}"]`);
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

  it("traces between names that are typed in full, without choosing from the list", async () => {
    render("flowchart LR\n  A[Access]\n  B[Border]\n  A --> B\n", [{ from: "A", to: "B" }]);
    clickText("Trace path");
    await waitForNode("A");
    const trace = () => [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace");
    type("From", "Acces");
    type("To", "border");
    expect(trace()?.disabled).toBe(true);
    type("From", "Access");
    expect(trace()?.disabled).toBe(false);
    await act(async () => {
      trace()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector(".trace-result")?.textContent).toContain("Border (B)");
  });

  it("leaves a name that two nodes share to the list", async () => {
    render("flowchart LR\n  A[Switch]\n  B[Switch]\n  C[Router]\n  A --> C\n  B --> C\n", [{ from: "A", to: "C" }]);
    clickText("Trace path");
    await waitForNode("A");
    type("From", "Switch");
    type("To", "Router");
    expect([...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.disabled).toBe(true);
  });

  it("clears the picks, the chips, and the end outlines", async () => {
    const source = "flowchart LR\n  inet[Internet]\n  fw[Firewall]\n  inet --> fw\n";
    render(source, [{ from: "inet", to: "fw" }]);
    clickText("Trace path");
    await pick("From", "inet");
    await pick("To", "fw");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector(".is-traced")).not.toBeNull();
    expect(host?.querySelector(".is-trace-end")).not.toBeNull();
    expect(host?.querySelector('[aria-pressed="true"]')).not.toBeNull();
    clickText("Clear");
    const from = host?.querySelector('input[aria-label="From"]') as HTMLInputElement | null;
    const to = host?.querySelector('input[aria-label="To"]') as HTMLInputElement | null;
    expect(from?.value).toBe("");
    expect(to?.value).toBe("");
    expect(host?.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(host?.querySelector(".is-selected")).toBeNull();
    expect(host?.querySelector(".is-trace-end")).toBeNull();
    expect(host?.querySelector(".is-traced")).toBeNull();
    expect(host?.querySelector(".is-untraced")).toBeNull();
    expect(host?.querySelector(".trace-result")).toBeNull();
    expect(host?.querySelector(".trace-panel")).not.toBeNull();
    expect(source).toBe("flowchart LR\n  inet[Internet]\n  fw[Firewall]\n  inet --> fw\n");
  });

  function actionLabels(): string[] {
    return [...(host?.querySelectorAll(".trace-actions button") ?? [])].map((button) => button.textContent?.trim() ?? "");
  }

  it("keeps Trace, Clear, and Cancel on one row under From and To", async () => {
    const source = "flowchart LR\n  A[Access]\n  B[Border]\n  A --> B\n";
    render(source, [{ from: "A", to: "B" }]);
    clickText("Trace path");
    const row = () => host?.querySelector(".trace-actions");
    const picks = host?.querySelector(".trace-body");
    expect(actionLabels()).toEqual(["Trace", "Clear", "Cancel"]);
    expect(picks?.compareDocumentPosition(row() as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row()?.querySelector("button")?.textContent).toBe("Trace");
    clickText("Clear");
    expect(actionLabels()).toEqual(["Trace", "Clear", "Cancel"]);
    expect(host?.querySelector(".trace-panel")).not.toBeNull();
    await pick("From", "A");
    await pick("To", "B");
    await act(async () => {
      [...(host?.querySelectorAll(".trace-actions button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector(".trace-result")).not.toBeNull();
    expect(actionLabels()).toEqual(["Trace", "Clear", "Cancel"]);
    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    expect(css).toMatch(/\.trace-actions \{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.trace-actions \{[^}]*width:\s*100%/);
    expect(css).toMatch(/\.trace-panel \{[^}]*flex-direction:\s*column/);
    expect(css).toMatch(/\.trace-body \{[^}]*overflow:\s*auto/);
    expect(css).toMatch(/\.diagram-tools \.trace-panel \{[^}]*right:\s*0/);
    expect(css).toMatch(
      /@media \(max-width:\s*1279px\) \{[^}]*\.diagram-tools \.trace-panel \{[^}]*position:\s*fixed[^}]*left:\s*0\.75rem[^}]*right:\s*0\.75rem/s,
    );
  });

  it("closes from Cancel and keeps the current trace", async () => {
    const source = "flowchart LR\n  A[Access]\n  B[Border]\n  A --> B\n";
    render(source, [{ from: "A", to: "B" }]);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "B");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector(".is-traced")).not.toBeNull();
    const cancel = [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Cancel");
    expect(cancel?.classList.contains("btn-ghost")).toBe(true);
    act(() => {
      cancel?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host?.querySelector(".trace-panel")).toBeNull();
    expect(host?.querySelector(".is-traced")).not.toBeNull();
    expect(host?.querySelector(".trace-result")).toBeNull();
  });

  it("closes on a pointer outside the panel and keeps the trace", async () => {
    const source = "flowchart LR\n  A[Access]\n  B[Border]\n  A --> B\n";
    render(source, [{ from: "A", to: "B" }]);
    clickText("Trace path");
    await pick("From", "A");
    await pick("To", "B");
    await act(async () => {
      [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Trace")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    act(() => {
      outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(host?.querySelector(".trace-panel")).toBeNull();
    expect(host?.querySelector(".is-traced")).not.toBeNull();
    outside.remove();
  });

  it("toggles the trace panel from the command palette", async () => {
    render("flowchart LR\n  A[A]\n  B[B]\n  A --> B\n");
    const ctx: CommandContext = { ...EMPTY_COMMAND_HOST, query: "", navigate: () => undefined, route: "editor" };
    const command = collectCommands(ctx).find((item) => item.id === "editor.tracePath");
    expect(command?.title).toBe("Trace path");
    expect(host?.querySelector(".trace-panel")).toBeNull();
    await act(async () => {
      await command?.run(ctx);
    });
    expect(host?.querySelector(".trace-panel")).not.toBeNull();
    expect(host?.querySelector('button[aria-expanded="true"]')?.textContent).toBe("Trace path");
    await act(async () => {
      await command?.run(ctx);
    });
    expect(host?.querySelector(".trace-panel")).toBeNull();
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

  it("fills From from a chip, marks it, and shows the id only when it differs", async () => {
    const source = "flowchart LR\n  inet[Internet]\n  fw[Firewall]\n  inet --> fw\n";
    render(source, [
      { from: "inet", to: "fw" },
    ]);
    clickText("Trace path");
    await waitForNode("inet");
    const internet = host?.querySelector('[data-node-id="inet"]');
    const firewall = host?.querySelector('[data-node-id="fw"]');
    expect(internet?.textContent).toBe("Internetinet");
    expect(internet?.querySelector(".trace-chip-id")?.textContent).toBe("inet");
    expect(firewall?.textContent).toBe("Firewallfw");
    await act(async () => {
      internet?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const from = host?.querySelector('input[aria-label="From"]') as HTMLInputElement | null;
    expect(from?.value).toBe("Internet");
    expect(internet?.getAttribute("aria-pressed")).toBe("true");
    expect(internet?.classList.contains("is-selected")).toBe(true);
    expect(host?.querySelector("#r-flowchart-inet-0")?.classList.contains("is-trace-end")).toBe(true);

    type("From", "Fire");
    const fromPick = host?.querySelector('input[aria-label="From"]')?.closest(".trace-pick");
    expect(fromPick?.querySelector('[data-node-id="inet"]')).toBeNull();
    expect(fromPick?.querySelector('[data-node-id="fw"]')).not.toBeNull();
    expect((host?.querySelector('input[aria-label="From"]') as HTMLInputElement | null)?.value).toBe("Fire");

    const same = "flowchart LR\n  Internet[Internet]\n";
    act(() => root?.unmount());
    host?.remove();
    render(same);
    clickText("Trace path");
    await waitForNode("Internet");
    const once = host?.querySelector('[data-node-id="Internet"]');
    expect(once?.textContent).toBe("Internet");
    expect(once?.querySelector(".trace-chip-id")).toBeNull();
    const input = host?.querySelector('input[aria-label="From"]') as HTMLInputElement | null;
    await act(async () => {
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(input?.value).toBe("Internet");
    expect(once?.getAttribute("aria-pressed")).toBe("true");
  });
});
