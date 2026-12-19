/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";
import { blankCircuit, emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import { blankRow, emptyRackElevation, type RackDevice } from "../../server/src/racks/model.ts";

const map = emptyCableMap("Lab cables");
map.runs = [
  { ...blankRun("r1"), label: "B1-02-R3-P1-12", media: "OS2", length: "30 m" },
  { ...blankRun("r2"), label: "Patch 7", media: "Cat6A", length: "3 m" },
];
const inventory = emptyCircuitInventory("Lab circuits");
inventory.circuits = [{ ...blankCircuit("c1"), circuitId: "EXA-100", carrier: "Example Fiber", bandwidth: "1 Gbps" }];
const racks = emptyRackElevation("Lab racks");
racks.devices = [
  { ...(blankRow("devices", "d1") as RackDevice), rack: "R01", position: "40", heightU: "2", name: "hq", role: "Router" },
  { ...(blankRow("devices", "d2") as RackDevice), rack: "R02", position: "10", heightU: "1", name: "Branch" },
];

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      listCableMaps: async () => ({
        maps: [
          { path: "Sites/Lab.cablemap.json", name: "Lab cables", mtimeMs: 1, runs: 2, labels: ["B1-02-R3-P1-12", "Patch 7"] },
          { path: "Other.cablemap.json", name: "Alpha", mtimeMs: 1, runs: 0, labels: [] },
        ],
      }),
      readCableMap: async (path: string) => ({ path, hash: "h", document: map }),
      listCircuitInventories: async () => ({
        inventories: [{ path: "Lab.circuits.json", name: "Lab circuits", mtimeMs: 1, circuits: 1, circuitIds: ["EXA-100"], carriers: ["Example Fiber"] }],
      }),
      readCircuitInventory: async (path: string) => ({ path, hash: "h", document: inventory }),
      listRackElevations: async () => ({
        elevations: [
          {
            path: "Lab.racks.json",
            name: "Lab racks",
            mtimeMs: 1,
            racks: 2,
            devices: 2,
            pdus: 0,
            site: "Lab",
            room: "",
            tenant: "",
            rackNames: ["R01", "R02"],
            deviceNames: ["hq", "Branch"],
          },
        ],
      }),
      readRackElevation: async (path: string) => ({ path, hash: "h", document: racks }),
    },
  };
});

vi.mock("../src/lib/mermaidRender", () => ({ inspectMermaid: async () => ({ ok: true, diagram: {} }) }));
vi.mock("../src/lib/mermaidFacts", () => ({
  readAstFacts: () => ({
    kind: "flowchart",
    nodes: [
      { id: "hq", label: "HQ" },
      { id: "br1", label: "Branch" },
    ],
    edges: [{ from: "hq", to: "br1" }],
  }),
}));

const { LinkedDocDialog } = await import("../src/components/LinkedDocDialog");

const SOURCE = ["flowchart LR", "  hq --> br1", ""].join("\n");

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) throw new Error("element missing");
  act(() => element.click());
}

function button(host: HTMLElement, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === text);
  if (!found) throw new Error(`button ${text} missing`);
  return found;
}

describe("Add from cable map and circuit inventory dialogs", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  async function open(props: Record<string, unknown>) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(LinkedDocDialog, { source: SOURCE, linked: [], onClose: () => undefined, onApply: () => undefined, ...props } as never),
        ),
      );
    });
    await flush();
    return host;
  }

  const box = (text: string) =>
    [...host!.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find((entry) => entry.parentElement?.textContent?.includes(text));

  it("picks a cable map, tags a link, and turns cable labels on for a first link", async () => {
    const applied: { next: string; summary: string }[] = [];
    await open({ kind: "cable", onApply: (next: string, summary: string) => applied.push({ next, summary }) });
    expect(host!.textContent).toContain("Add from cable map");
    const options = [...host!.querySelectorAll("[role='option']")];
    expect(options.map((option) => option.textContent)).toEqual([expect.stringContaining("Alpha"), expect.stringContaining("Lab cables")]);
    click(options[1]);
    click(button(host!, "Next"));
    await flush();
    expect(host!.querySelector("[aria-current='step']")?.textContent).toContain("Choose cables and links");
    expect(host!.textContent).toContain("OS2 · 30 m");
    expect(button(host!, "Add tags").disabled).toBe(true);
    click(box("Patch 7"));
    click(box("hq → br1") ?? box("HQ"));
    expect(box("Show cable labels on the diagram")?.checked).toBe(true);
    click(button(host!, "Add tags"));
    expect(applied).toHaveLength(1);
    expect(applied[0]?.next).toContain("cableMaps:");
    expect(applied[0]?.next).toContain("Sites/Lab.cablemap.json");
    expect(applied[0]?.next).toContain("cableLabels: true");
    expect(applied[0]?.next).toContain("layers: true");
    expect(applied[0]?.next).toContain("%% nerdgram:tag hq>br1#0 cable:Patch%207");
    expect(applied[0]?.summary).toBe("Added 1 tag to 1 link from Lab cables.");
  });

  it("lists linked inventories first with Unlink, and tags a WAN link with a circuit", async () => {
    const unlinked: string[] = [];
    const applied: string[] = [];
    const linkedSource = `---\nnerdgram:\n  circuitInventories:\n    - Lab.circuits.json\n---\n${SOURCE}`;
    await open({
      kind: "circuit",
      source: linkedSource,
      linked: ["Lab.circuits.json"],
      onUnlink: (path: string) => unlinked.push(path),
      onApply: (next: string) => applied.push(next),
    });
    expect(host!.textContent).toContain("Linked to this diagram");
    click(host!.querySelector<HTMLButtonElement>('button[aria-label="Unlink Lab circuits"]'));
    expect(unlinked).toEqual(["Lab.circuits.json"]);
    click(button(host!, "Next"));
    await flush();
    expect(host!.textContent).toContain("Example Fiber · 1 Gbps");
    // A diagram that already links an inventory keeps its labels setting: off here.
    expect(box("Show circuit labels on the diagram")?.checked).toBe(false);
    click(box("EXA-100"));
    click(box("hq → br1") ?? box("HQ"));
    click(button(host!, "Add tags"));
    expect(applied[0]).toContain("%% nerdgram:tag hq>br1#0 circuit:EXA-100");
    expect(applied[0]).not.toContain("circuitLabels");
    expect(applied[0]?.match(/Lab\.circuits\.json/g)).toHaveLength(1);
  });

  it("tags a node with a device, picks the node with the same name, and offers no labels", async () => {
    const applied: { next: string; summary: string }[] = [];
    await open({ kind: "rack", onApply: (next: string, summary: string) => applied.push({ next, summary }) });
    expect(host!.textContent).toContain("Add from rack elevation");
    click(host!.querySelector("[role='option']"));
    click(button(host!, "Next"));
    await flush();
    expect(host!.querySelector("[aria-current='step']")?.textContent).toContain("Choose devices and nodes");
    expect(host!.textContent).toContain("Rack R01 U40–U41 · Router");
    expect(host!.textContent).toContain("Apply to nodes");
    expect(host!.textContent).not.toContain("labels on the diagram");
    click(box("hq"));
    expect(box("HQ")?.checked).toBe(true);
    expect(box("Branch")?.checked).toBe(false);
    click(button(host!, "Add tags"));
    expect(applied[0]?.next).toContain("rackElevations:");
    expect(applied[0]?.next).toContain("Lab.racks.json");
    expect(applied[0]?.next).toContain("layers: true");
    expect(applied[0]?.next).toContain("%% nerdgram:tag hq device:hq");
    expect(applied[0]?.next).not.toContain("Labels");
    expect(applied[0]?.summary).toBe("Added 1 tag to 1 node from Lab racks.");
  });

  it("picks a node whose label, not its ID, is the device name", async () => {
    await open({ kind: "rack" });
    click(host!.querySelector("[role='option']"));
    click(button(host!, "Next"));
    await flush();
    const nodeBox = () =>
      [...host!.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find((entry) => entry.parentElement?.textContent?.startsWith("Branch (br1)"));
    expect(nodeBox()?.checked).toBe(false);
    click(box("Rack R02"));
    expect(nodeBox()?.checked).toBe(true);
  });
});
