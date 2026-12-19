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

  /** Open the linked panel, where Remove tags lives. */
  function openPanel() {
    if (!host?.querySelector(".linked-data-panel")) act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-data"] > button')?.click());
  }

  /** Open Remove tags and read its items. Closes the menu again. */
  function menuLabels(): string[] {
    openPanel();
    const button = host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button');
    act(() => button?.click());
    const labels = [...(host?.querySelectorAll('[role="menuitem"]') ?? [])].map((item) => item.textContent ?? "");
    act(() => button?.click());
    return labels;
  }

  /** Pick a Remove tags item, then answer the styled confirmation. */
  async function removeVia(label: string, answer = "[data-confirm-accept]") {
    openPanel();
    if (!host?.querySelector('[role="menu"]')) act(() => host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.click());
    const item = [...(host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].find((button) => button.textContent === label);
    expect(item).toBeDefined();
    act(() => item?.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      document.querySelector<HTMLButtonElement>(answer)?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("hides the picker while layers are off, even when tag lines are present", () => {
    render(`${body}%% nerdgram:tag A l2\n`);
    expect(host?.querySelector(".layer-picker")).toBeNull();
    expect(host?.querySelector("button")?.textContent).toBe("Layers");
    expect(host?.querySelector("button")?.getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the lens row when layers are on, and a lens does not change the file", () => {
    let text = withLayers("%% nerdgram:tag A l3\n%% nerdgram:tag B l3\n");
    render(text, (next) => {
      text = next;
    });
    expect(host?.querySelector(".layer-picker")).toBeTruthy();
    const routing = host?.querySelector<HTMLButtonElement>('[data-lens="routing"]');
    act(() => routing?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(text).toBe(withLayers("%% nerdgram:tag A l3\n%% nerdgram:tag B l3\n"));
    expect(routing?.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("nerdgram.lens")).toBe(JSON.stringify({ "Lab/One.mmd": "routing" }));
    expect(localStorage.getItem("nerdgram.layerView")).toBe(JSON.stringify({ "Lab/One.mmd": "l3" }));
  });

  it("disables a lens with nothing to show, with a title that says why", () => {
    render(withLayers("%% nerdgram:tag A l2\n"));
    const lens = (id: string) => host?.querySelector<HTMLButtonElement>(`[data-lens="${id}"]`);
    expect(lens("switching")?.disabled).toBe(false);
    expect(lens("physical")?.disabled).toBe(true);
    expect(lens("physical")?.title).toBe("Nothing is tagged l1.");
    expect(lens("wan")?.title).toBe("No link has a circuit tag.");
    expect(lens("everything")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("names the labels the lens draws, and says when the file turns them off", () => {
    const on = applyDiagramPatch(withLayers("%% nerdgram:tag A>B#0 l1 cable:X-9\n"), { cableLabels: true });
    if (!on.ok) throw new Error(on.error);
    localStorage.setItem("nerdgram.lens", JSON.stringify({ "Lab/One.mmd": "physical" }));
    render(on.source);
    expect(host?.querySelector('[data-testid="lens-hint"]')?.textContent).toBe("Cable labels");
    act(() => root?.unmount());
    host?.remove();
    render(withLayers("%% nerdgram:tag A>B#0 l1 cable:X-9\n"));
    expect(host?.querySelector('[data-testid="lens-hint"]')?.textContent).toBe("Cable labels are off");
    act(() => host?.querySelector<HTMLButtonElement>('[data-lens="everything"]')?.click());
    expect(host?.querySelector('[data-testid="lens-hint"]')?.textContent).toBe("No labels");
  });

  it("keeps a finer view inside the lens until the next lens pick", () => {
    render(withLayers("%% nerdgram:tag A l2 site:HQ\n"));
    act(() => host?.querySelector<HTMLButtonElement>('[data-lens="switching"]')?.click());
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="view-picker"]')?.click());
    const site = [...(host?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].find((option) => option.textContent?.includes("Site HQ"));
    act(() => site?.click());
    expect(host?.querySelector('[data-testid="view-picker"]')?.getAttribute("aria-label")).toBe("View: Site HQ");
    expect(host?.querySelector('[data-lens="switching"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("nerdgram.layerView")).toContain('"Lab/One.mmd":"site:HQ"');
    act(() => host?.querySelector<HTMLButtonElement>('[data-lens="switching"]')?.click());
    expect(localStorage.getItem("nerdgram.layerView")).toContain('"Lab/One.mmd":"l2"');
  });

  it("returns to Everything and clears dimming when the last tag line is deleted", async () => {
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab/One.mmd": "l3" }));
    localStorage.setItem("nerdgram.lens", JSON.stringify({ "Lab/One.mmd": "routing" }));
    let text = withLayers("%% nerdgram:tag A l3\n");
    const draw = () => {
      act(() => root?.unmount());
      host?.remove();
      return render(text, (next) => {
        text = next;
      });
    };
    draw();
    expect(host?.querySelector('[data-lens="routing"]')?.getAttribute("aria-pressed")).toBe("true");
    text = withLayers("");
    const { preview } = draw();
    const dimmed = document.createElement("span");
    dimmed.className = "is-dimmed";
    preview.appendChild(dimmed);
    expect(host?.querySelector(".lens-switch")).toBeNull();
    expect(host?.textContent).toContain("Tag a node or a link to filter this diagram.");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(preview.querySelector(".is-dimmed")).toBeNull();
    expect(localStorage.getItem("nerdgram.layerView")).toContain('"Lab/One.mmd":"all"');
  });

  it("disables the toggle with the blocking views, and unlocks after removing the tags that keep Layers on", async () => {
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
    expect(menuLabels()).toEqual(["L2 tags (1)", "VLAN tags (1)", "Tags that keep Layers on (2)", "Every tag (2)"]);
    await removeVia("Tags that keep Layers on (2)");
    expect(text).not.toContain("l2");
    expect(text).not.toContain("vlan:");
    draw();
    const unlocked = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Layers");
    expect(unlocked?.hasAttribute("aria-disabled")).toBe(false);
  });

  it("removes free tags without removing the other views", async () => {
    let text = withLayers("%% nerdgram:tag A l2 campus\n");
    render(text, (next) => {
      text = next;
    });
    await removeVia("Free tags (1)");
    expect(text).toContain("%% nerdgram:tag A l2");
    expect(text).not.toContain("campus");
  });

  it("lists cable and circuit tags, never offers an empty kind, and keeps the toggle unlocked", async () => {
    let text = withLayers("%% nerdgram:tag A>B#0 cable:X-9 circuit:EXA-1\n");
    render(text, (next) => {
      text = next;
    });
    const toggle = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Layers");
    expect(toggle?.hasAttribute("aria-disabled")).toBe(false);
    expect(host?.textContent).not.toContain("Clear all layers");
    expect(menuLabels()).toEqual(["Cable tags (1)", "Circuit tags (1)", "Every tag (2)"]);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.click());
    await removeVia("Cable tags (1)");
    expect(text).toContain("%% nerdgram:tag A>B#0 circuit:EXA-1");
    expect(text).not.toContain("cable:");
  });

  it("lists device tags as their own kind and keeps the toggle unlocked", async () => {
    let text = withLayers("%% nerdgram:tag A device:core-01\n");
    render(text, (next) => {
      text = next;
    });
    const toggle = [...(host?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Layers");
    expect(toggle?.hasAttribute("aria-disabled")).toBe(false);
    expect(menuLabels()).toEqual(["Device tags (1)"]);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.click());
    await removeVia("Device tags (1)");
    expect(text).not.toContain("device:");
  });

  it("asks in the styled dialog, and Cancel leaves the file alone", async () => {
    let text = withLayers("%% nerdgram:tag A l2\n");
    const before = text;
    render(text, (next) => {
      text = next;
    });
    expect(menuLabels()).toEqual(["L2 tags (1)"]);
    await removeVia("L2 tags (1)", "[data-confirm-cancel]");
    expect(text).toBe(before);
    expect(host?.querySelector(".layer-confirm")).toBeNull();
  });

  it("hides Remove tags without tag lines and disables it while read-only", () => {
    render(withLayers(""), () => undefined);
    expect(host?.querySelector('[data-testid="layer-remove-tags"]')).toBeNull();
    act(() => root?.unmount());
    host?.remove();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <LayerControls source={withLayers("%% nerdgram:tag A l2\n")} path="Lab/One.mmd" readOnly previewRef={{ current: null }} svgMark="" onSource={() => undefined} />
        </MemoryRouter>,
      );
    });
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-data"] > button')?.click());
    expect(host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.disabled).toBe(true);
  });

  it("does nothing from the palette while layers are locked", () => {
    let called = false;
    const command = layersPaletteCommand({
      lockMessage: "Layers can't be turned off while L2 has content. Remove those tags first with Remove tags.",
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

  const openChip = () => act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-data"] > button')?.click());
  const unlinkButton = () => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Campus"]') ?? null;

  it("offers Unlink for each linked plan while layers stay on", () => {
    const asked: string[] = [];
    render({ onUnlinkPlan: (path) => asked.push(path) });
    expect(host?.querySelector('[data-testid="linked-data"] > button')?.textContent).toContain("1 linked");
    expect(unlinkButton()).toBeNull();
    openChip();
    expect(host?.querySelector('[data-testid="ip-link-section"]')?.textContent).toContain("Campus");
    expect(host?.querySelector(".linked-panel")?.textContent).toContain("1 VLAN tagged, all found in the plan.");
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
    openChip();
    const toggle = host?.querySelector<HTMLButtonElement>('button[aria-label="IP labels"]');
    expect(toggle?.textContent).toBe("IP labels");
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    act(() => toggle?.click());
    expect(sources[0]).toContain("ipLabels: true");
    act(() => root?.unmount());
    host?.remove();
    render({ source: sources[0] ?? "", onSource: (next) => sources.push(next) });
    openChip();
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

  function render(source: string, onSource: (next: string) => void, asked: string[] = [], withRacks = false) {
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
              ...(withRacks
                ? [
                    {
                      kind: "rack" as const,
                      docs: [{ path: "Lab.racks.json", name: "Lab racks" }],
                      check: { ...noChecks, unknown: ["ghost-01"] },
                      onAdd: () => undefined,
                      onUnlink: (path: string) => asked.push(path),
                      unlinkReady: true,
                    },
                  ]
                : []),
            ]}
          />
        </MemoryRouter>,
      );
    });
    return host;
  }

  it("shows each linked kind with Unlink, a labels toggle, its checks, and a summary", () => {
    const sources: string[] = [];
    const asked: string[] = [];
    render(withLayers("%% nerdgram:tag A>B#0 cable:X-9\n"), (next) => sources.push(next), asked);
    const button = () => host?.querySelector<HTMLButtonElement>('[data-testid="linked-data"] > button') ?? null;
    expect(button()?.textContent).toContain("2 linked");
    expect(button()?.getAttribute("aria-label")).toBe("2 linked documents, 2 checks need a look");
    act(() => button()?.click());
    expect(host?.querySelector('[data-testid="ip-link-section"]')).toBeNull();
    expect(host?.querySelector('[aria-label="Cable map checks"]')?.textContent).toContain("Not in a linked cable map: X-9");
    expect(host?.querySelector('[data-testid="cable-link-section"]')?.textContent).toContain("1 cable tagged.");
    expect(host?.querySelector('[data-testid="circuit-link-section"]')?.textContent).toContain("No circuits tagged yet.");
    expect(host?.querySelector('[aria-label="Circuit inventory checks"]')?.textContent).toContain("the term ends 2027-01-15, in 28 days");
    expect(host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Lab circuits"]')?.disabled).toBe(true);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.click());
    const items = [...(host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].map((item) => item.textContent);
    expect(items).toEqual(["Add from cable map"]);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.click());
    const toggle = host?.querySelector<HTMLButtonElement>('button[aria-label="Cable labels"]');
    expect(toggle?.textContent).toBe("Cable labels");
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    act(() => toggle?.click());
    expect(sources[0]).toContain("cableLabels: true");
    act(() => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Lab cables"]')?.click());
    expect(asked).toEqual(["Lab.cablemap.json"]);
    expect(host?.querySelector(".linked-data-panel")).toBeNull();
  });

  it("shows a linked rack elevation with its device checks, no labels toggle, and Unlink", () => {
    const asked: string[] = [];
    render(withLayers("%% nerdgram:tag A device:core-01\n  %% nerdgram:tag B device:ghost-01\n"), () => undefined, asked, true);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-data"] > button')?.click());
    expect(host?.querySelector('[data-testid="rack-link-section"]')?.textContent).toContain("2 devices tagged.");
    expect(host?.querySelector('[aria-label="Rack elevation checks"]')?.textContent).toContain("Not in a linked rack elevation: ghost-01");
    expect(host?.querySelector('button[aria-label="Rack labels"]')).toBeNull();
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.click());
    const items = [...(host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].map((item) => item.textContent);
    expect(items).toEqual(["Add from cable map", "Add from rack elevation"]);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.click());
    act(() => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink Lab racks"]')?.click());
    expect(asked).toEqual(["Lab.racks.json"]);
  });
});
