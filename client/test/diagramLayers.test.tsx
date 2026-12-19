/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { LayerControls } from "../src/components/LayerControls";
import { layersPaletteCommand } from "../src/lib/layerPreview";
import { applyDiagramPatch } from "../src/lib/frontMatter";
import { markLayerPreview } from "../src/lib/layerPreview";
import type { AstFacts } from "../../server/src/diagramLint.ts";

const body = "flowchart LR\n  A[A] --> B[B]\n";

function withLayers(extra: string): string {
  const on = applyDiagramPatch(body, { layers: true });
  if (!on.ok) throw new Error(on.error);
  return `${on.source}${extra}`;
}

describe("layer controls", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    localStorage.clear();
  });

  function render(source: string, onSource: (next: string) => void = () => undefined) {
    host = document.createElement("div");
    document.body.appendChild(host);
    const preview = document.createElement("div");
    preview.className = "preview";
    host.appendChild(preview);
    const mount = document.createElement("div");
    host.appendChild(mount);
    const previewRef = { current: preview };
    root = createRoot(mount);
    act(() => {
      root?.render(
        <LayerControls source={source} path="Lab/One.mmd" readOnly={false} previewRef={previewRef} svgMark="" onSource={onSource} />,
      );
    });
    return { preview };
  }

  it("hides the picker while layers are off, even when tag lines are present", () => {
    render(`${body}%% nerdgram:tag A l2\n`);
    expect(host?.querySelector(".layer-picker")).toBeNull();
    expect(host?.querySelector("button")?.textContent).toBe("Layers");
    expect(host?.querySelector("button")?.getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the picker when layers are on, and a choice does not change the file", () => {
    let text = withLayers("%% nerdgram:tag A l3\n%% nerdgram:tag B l3\n");
    render(text, (next) => {
      text = next;
    });
    expect(host?.querySelector(".layer-picker")).toBeTruthy();
    const l3 = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "L3");
    act(() => l3?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(text).toBe(withLayers("%% nerdgram:tag A l3\n%% nerdgram:tag B l3\n"));
    expect(l3?.getAttribute("aria-pressed")).toBe("true");
  });

  it("returns to All and clears dimming when the last tag line is deleted", async () => {
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab/One.mmd": "l3" }));
    let text = withLayers("%% nerdgram:tag A l3\n");
    const draw = () => {
      act(() => root?.unmount());
      host?.remove();
      return render(text, (next) => {
        text = next;
      });
    };
    draw();
    const l3 = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "L3");
    expect(l3?.getAttribute("aria-pressed")).toBe("true");
    text = withLayers("");
    const { preview } = draw();
    const dimmed = document.createElement("span");
    dimmed.className = "is-dimmed";
    preview.appendChild(dimmed);
    const all = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "All");
    expect(all?.getAttribute("aria-pressed")).toBe("true");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(preview.querySelector(".is-dimmed")).toBeNull();
    expect(localStorage.getItem("nerdgram.layerView")).toContain('"Lab/One.mmd":"all"');
  });

  it("disables the toggle with the blocking views, and unlocks after Clear all layers", () => {
    let text = withLayers("%% nerdgram:tag A l2\n%% nerdgram:tag B vlan:10\n");
    const draw = () => {
      act(() => root?.unmount());
      host?.remove();
      render(text, (next) => {
        text = next;
      });
    };
    draw();
    const toggle = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Layers");
    expect(toggle?.getAttribute("aria-disabled")).toBe("true");
    expect(toggle?.getAttribute("title")).toMatch(/L2/);
    expect(toggle?.getAttribute("title")).toMatch(/VLAN/);
    const clearAll = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Clear all layers");
    act(() => clearAll?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const remove = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Remove");
    act(() => remove?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(text).not.toContain("l2");
    expect(text).not.toContain("vlan:");
    draw();
    const unlocked = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Layers");
    expect(unlocked?.hasAttribute("aria-disabled")).toBe(false);
  });

  it("clears free tags without removing the other views", () => {
    let text = withLayers("%% nerdgram:tag A l2 campus\n");
    render(text, (next) => {
      text = next;
    });
    const clearFree = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Clear free tags");
    act(() => clearFree?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const remove = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Remove");
    act(() => remove?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(text).toContain("%% nerdgram:tag A l2");
    expect(text).not.toContain("campus");
  });

  it("does nothing from the palette while layers are locked", () => {
    let called = false;
    const command = layersPaletteCommand({
      lockMessage: "Layers can't be turned off while L2 has content. Clear them first.",
      readOnly: false,
      onToggle: () => {
        called = true;
      },
    });
    void command.run({} as never);
    expect(called).toBe(false);
    expect(command.detail).toMatch(/L2/);
  });
});

describe("layer preview classes", () => {
  it("dims the nodes and links the view hides and leaves the source alone", () => {
    const source = withLayers("%% nerdgram:tag A l3\n");
    const host = document.createElement("div");
    host.innerHTML = `
      <g class="node" id="r-flowchart-A-0"></g>
      <g class="node" id="r-flowchart-B-0"></g>
      <path id="r-L_A_B_0"></path>
    `;
    const facts: AstFacts = {
      kind: "flowchart",
      nodes: [
        { id: "A", label: "A" },
        { id: "B", label: "B" },
      ],
      edges: [{ from: "A", to: "B" }],
    };
    markLayerPreview(host, facts, {
      nodes: ["A"],
      edges: [],
    });
    expect(host.querySelector("#r-flowchart-A-0")?.classList.contains("is-dimmed")).toBe(false);
    expect(host.querySelector("#r-flowchart-B-0")?.classList.contains("is-dimmed")).toBe(true);
    expect(host.querySelector("#r-L_A_B_0")?.classList.contains("is-dimmed")).toBe(true);
    markLayerPreview(host, facts, null);
    expect(host.querySelector(".is-dimmed")).toBeNull();
    expect(source).toBe(withLayers("%% nerdgram:tag A l3\n"));
  });
});

describe("layer controls plan unlink", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(props: Partial<Parameters<typeof LayerControls>[0]>) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <LayerControls
            source={withLayers("%% nerdgram:tag A vlan:10\n")}
            path="Lab/One.mmd"
            readOnly={false}
            previewRef={{ current: null }}
            svgMark=""
            onSource={() => undefined}
            plans={[{ path: "Sites/Campus.ipplan.json", name: "Campus" }]}
            {...props}
          />
        </MemoryRouter>,
      );
    });
    return host;
  }

  const openChip = () => act(() => host?.querySelector<HTMLButtonElement>('[data-testid="ip-link-chip"] button.linked-chip')?.click());
  const unlinkButton = () => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Campus"]') ?? null;

  it("offers Unlink for each linked plan while layers stay on", () => {
    const asked: string[] = [];
    render({ onUnlinkPlan: (path) => asked.push(path) });
    expect(host?.querySelector('[data-testid="ip-link-chip"]')?.textContent).toContain("IP plan: Campus");
    expect(unlinkButton()).toBeNull();
    openChip();
    const button = unlinkButton();
    expect(button?.disabled).toBe(false);
    act(() => button?.click());
    expect(asked).toEqual(["Sites/Campus.ipplan.json"]);
  });

  it("waits for the linked plans to load, and hides Unlink without a handler", () => {
    render({ onUnlinkPlan: () => undefined, unlinkReady: false });
    openChip();
    expect(unlinkButton()?.disabled).toBe(true);
    act(() => root?.unmount());
    host?.remove();
    render({ onUnlinkPlan: () => undefined, readOnly: true });
    openChip();
    expect(unlinkButton()?.disabled).toBe(true);
    act(() => root?.unmount());
    host?.remove();
    render({});
    openChip();
    expect(unlinkButton()).toBeNull();
  });

  it("turns IP labels on and off in the file from the linked bar", () => {
    const sources: string[] = [];
    render({ onSource: (next) => sources.push(next) });
    const toggle = host?.querySelector<HTMLButtonElement>('button[aria-label="IP labels"]');
    expect(toggle?.textContent).toBe("IP");
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    act(() => toggle?.click());
    expect(sources[0]).toContain("ipLabels: true");
    act(() => root?.unmount());
    host?.remove();
    render({ source: sources[0] ?? "", onSource: (next) => sources.push(next) });
    const on = host?.querySelector<HTMLButtonElement>('button[aria-label="IP labels"]');
    expect(on?.getAttribute("aria-pressed")).toBe("true");
    act(() => on?.click());
    expect(sources[1]).not.toContain("ipLabels");
  });

  it("keeps Remove link, not Unlink, for a plan that is not in the library", () => {
    const asked: string[] = [];
    render({
      onUnlinkPlan: (path) => asked.push(path),
      planCheck: { missing: ["Sites/Campus.ipplan.json"], unknownVlans: [], unknownSubnets: [] },
    });
    expect(host?.querySelector(".linked-chip-badge")?.textContent).toContain("1");
    openChip();
    expect(unlinkButton()).toBeNull();
    expect(host?.querySelector(".linked-panel")?.textContent).toContain("not in this library");
    const remove = [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Remove link");
    act(() => remove?.click());
    expect(asked).toEqual(["Sites/Campus.ipplan.json"]);
  });
});

describe("layer controls cable and circuit chips", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  const noChecks = { missing: [], unknown: [], contracts: [] };

  function render(source: string, onSource: (next: string) => void, asked: string[] = []) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <LayerControls
            source={source}
            path="Lab/One.mmd"
            readOnly={false}
            previewRef={{ current: null }}
            svgMark=""
            onSource={onSource}
            linkedDocs={[
              {
                kind: "cable",
                docs: [{ path: "Lab.cablemap.json", name: "Lab cables" }],
                check: { missing: [], unknown: ["X-9"], contracts: [] },
                onAdd: () => undefined,
                onUnlink: (path) => asked.push(path),
                unlinkReady: true,
              },
              {
                kind: "circuit",
                docs: [{ path: "Lab.circuits.json", name: "Lab circuits" }],
                check: { ...noChecks, contracts: [{ id: "EXA-200", state: { kind: "ends", date: "2027-01-15", days: 28 } }] },
                unlinkReady: false,
                onUnlink: () => undefined,
              },
            ]}
          />
        </MemoryRouter>,
      );
    });
    return host;
  }

  it("shows each linked kind with Unlink, a labels toggle, and its checks", () => {
    const sources: string[] = [];
    const asked: string[] = [];
    render(withLayers("%% nerdgram:tag A>B#0 cable:X-9\n"), (next) => sources.push(next), asked);
    const chip = (id: string) => host?.querySelector<HTMLButtonElement>(`[data-testid="${id}-link-chip"] button.linked-chip`) ?? null;
    expect(chip("cable")?.textContent).toContain("Cable map: Lab cables");
    expect(chip("cable")?.getAttribute("aria-label")).toBe("Cable map Lab cables, 1 check needs a look");
    expect(chip("circuit")?.textContent).toContain("Circuits: Lab circuits");
    expect(host?.querySelector('[data-testid="ip-link-chip"]')).toBeNull();
    act(() => chip("cable")?.click());
    expect(chip("cable")?.getAttribute("aria-expanded")).toBe("true");
    expect(host?.querySelector('[aria-label="Cable map checks"]')?.textContent).toContain("Not in a linked cable map: X-9");
    expect(host?.textContent).toContain("Add from cable map");
    act(() => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Lab cables"]')?.click());
    expect(asked).toEqual(["Lab.cablemap.json"]);
    expect(host?.querySelector(".linked-panel")).toBeNull();
    act(() => chip("circuit")?.click());
    expect(host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Lab circuits"]')?.disabled).toBe(true);
    expect(host?.querySelector('[aria-label="Circuit inventory checks"]')?.textContent).toContain("the term ends 2027-01-15, in 28 days");
    expect(host?.textContent).not.toContain("Add from circuit inventory");
    const toggle = host?.querySelector<HTMLButtonElement>('button[aria-label="Cable labels"]');
    expect(toggle?.textContent).toBe("Cable");
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    act(() => toggle?.click());
    expect(sources[0]).toContain("cableLabels: true");
  });
});
