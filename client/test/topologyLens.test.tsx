/**
 * @vitest-environment happy-dom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { TopologyPage } from "../src/pages/TopologyPage";
import { menuItem, menuLabels, rightClick } from "./libraryMenuHelp";
import { topologyDim, topologyLensChoice, topologyLensSource } from "../src/lib/topologyLens";

const topology = vi.hoisted(() => vi.fn());
const readFile = vi.hoisted(() => vi.fn());
const setDimmed = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      topology,
      readFile,
      ouiStatus: vi.fn(async () => null),
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ version: 1, items: [] })),
      templates: vi.fn(async () => ({ templates: [] })),
    },
  };
});

vi.mock("../src/topology/scene", () => ({
  mountTopologyScene: vi.fn(async () => ({
    resize: () => true,
    fit: () => undefined,
    zoomBy: () => undefined,
    panBy: () => undefined,
    setAutoRotate: () => undefined,
    setPresentation: () => undefined,
    setShowLabels: () => undefined,
    setShowPorts: () => undefined,
    setPulses: () => undefined,
    setShortNames: () => undefined,
    setSelection: () => undefined,
    setHighlight: () => undefined,
    setDimmed,
    setTopView: () => undefined,
    setColors: () => undefined,
    dispose: () => undefined,
  })),
}));

const TAGGED = `---
nerdgram:
  layers: true
---
flowchart LR
  core-sw["core-sw"]
  dist-sw_example_net["dist-sw.example.net"]
  AP-1["AP-1"]
  core-sw --> dist-sw_example_net
  core-sw --> dist-sw_example_net
  core-sw --> AP-1
  %% nerdgram:tag core-sw l2 l3 vlan:10
  %% nerdgram:tag dist-sw_example_net l2 vlan:10
  %% nerdgram:tag AP-1 l3
  %% nerdgram:tag core-sw>dist-sw_example_net#0 l2 vlan:10
  %% nerdgram:tag core-sw>dist-sw_example_net#1 l3
`;

const PLAIN = `flowchart LR
  core-sw["core-sw"]
  dist-sw_example_net["dist-sw.example.net"]
  core-sw --> dist-sw_example_net
`;

const device = (id: string, name: string, source = false) => ({
  id,
  name,
  platform: "cisco C9300-48P",
  capability: "Router Switch",
  capabilityClass: "switch",
  managementIp: "",
  software: "",
  source,
});

const DEVICES = [device("core-sw", "core-sw", true), device("dist-sw.example.net", "dist-sw.example.net"), device("ap-1", "AP-1"), device("phone-9", "phone-9")];
const LINKS = [
  { id: "l1", localDevice: "core-sw", localPort: "Gi1/0/1", remoteDevice: "dist-sw.example.net", remotePort: "Gi1/0/2", mtu: "" },
  { id: "l2", localDevice: "core-sw", localPort: "Gi1/0/2", remoteDevice: "dist-sw.example.net", remotePort: "Gi1/0/3", mtu: "" },
  { id: "l3", localDevice: "core-sw", localPort: "Gi1/0/5", remoteDevice: "ap-1", remotePort: "Gi0", mtu: "" },
  { id: "l4", localDevice: "core-sw", localPort: "Gi1/0/9", remoteDevice: "phone-9", remotePort: "Port 1", mtu: "" },
];

function mockTopology(view: "2d" | "3d", source: string) {
  topology.mockResolvedValue({
    path: "Lab.mmd",
    file: "Lab.topology.json",
    view,
    warning: "",
    fresh: true,
    model: { kind: "neighbors", summary: "", devices: DEVICES, links: LINKS },
  });
  readFile.mockResolvedValue({ path: "Lab.mmd", name: "Lab.mmd", content: source, mtimeMs: 1, size: source.length, hash: "h" });
}

function render(node: ReactNode): { root: Root; host: HTMLDivElement } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { root, host };
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function page() {
  return (
    <MemoryRouter initialEntries={["/topology/Lab.mmd"]}>
      <CommandPaletteRoot>
        <Routes>
          <Route path="/topology/*" element={<TopologyPage />} />
        </Routes>
      </CommandPaletteRoot>
    </MemoryRouter>
  );
}

function lensButton(host: HTMLElement, name: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>(".topology-lens .lens-option")].find((entry) => entry.textContent === name);
  if (!button) throw new Error(`missing lens ${name}`);
  return button;
}

function dimmedDevices(host: HTMLElement): string[] {
  return [...host.querySelectorAll<SVGGElement>("g.is-lens-dim[data-device]")].map((node) => node.dataset.device ?? "").sort();
}

function dimmedLinks(host: HTMLElement): string[] {
  return [...host.querySelectorAll<SVGPathElement>("path.is-lens-dim[data-link]")].map((node) => node.dataset.link ?? "").sort();
}

describe("topology lens matching", () => {
  it("dims what the view leaves out, matching devices by name and parallel links in order", () => {
    const l2 = topologyDim(TAGGED, { kind: "layer", id: "l2" }, DEVICES, LINKS);
    expect([...l2.devices].sort()).toEqual(["ap-1", "phone-9"]);
    expect([...l2.links].sort()).toEqual(["l2", "l3", "l4"]);
    const l3 = topologyDim(TAGGED, { kind: "layer", id: "l3" }, DEVICES, LINKS);
    expect([...l3.devices].sort()).toEqual(["phone-9"]);
    expect([...l3.links].sort()).toEqual(["l1", "l4"]);
    const vlan = topologyDim(TAGGED, { kind: "vlan", id: 10 }, DEVICES, LINKS);
    expect([...vlan.devices].sort()).toEqual(["ap-1", "phone-9"]);
  });

  it("dims nothing for the whole diagram", () => {
    const all = topologyDim(TAGGED, { kind: "all" }, DEVICES, LINKS);
    expect(all.devices.size).toBe(0);
    expect(all.links.size).toBe(0);
  });

  it("matches a device by its diagram ID when the label differs", () => {
    const source = TAGGED.replace('dist-sw_example_net["dist-sw.example.net"]', 'dist-sw_example_net["Distribution"]');
    const l2 = topologyDim(source, { kind: "layer", id: "l2" }, DEVICES, LINKS);
    expect(l2.devices.has("dist-sw.example.net")).toBe(false);
  });

  it("offers lenses only when layers are on and the diagram has tag lines", () => {
    expect(topologyLensSource(TAGGED).available).toBe(true);
    expect(topologyLensSource(PLAIN).available).toBe(false);
    expect(topologyLensSource(TAGGED.replace("layers: true", "layers: false")).available).toBe(false);
    expect(topologyLensChoice(topologyLensSource(PLAIN), "routing", { kind: "all" })).toEqual({ lens: "everything", choice: { kind: "all" } });
    expect(topologyLensChoice(topologyLensSource(TAGGED), "routing", { kind: "all" })).toEqual({ lens: "routing", choice: { kind: "layer", id: "l3" } });
    // A finer view stays until the next lens pick, as in the editor.
    expect(topologyLensChoice(topologyLensSource(TAGGED), "switching", { kind: "vlan", id: 10 })).toEqual({ lens: "switching", choice: { kind: "vlan", id: 10 } });
    // A lens with nothing tagged falls back to Everything.
    expect(topologyLensChoice(topologyLensSource(TAGGED), "wan", { kind: "all" }).lens).toBe("everything");
  });
});

describe("topology view lens row", () => {
  const roots: Root[] = [];
  afterEach(() => {
    for (const root of roots) act(() => root.unmount());
    roots.length = 0;
    document.body.innerHTML = "";
    localStorage.clear();
    vi.restoreAllMocks();
    setDimmed.mockReset();
  });

  it("hides the lens row when the diagram has no tag lines", async () => {
    mockTopology("2d", PLAIN);
    const view = render(page());
    roots.push(view.root);
    await settle();
    expect(view.host.querySelector(".topology-flat")).toBeTruthy();
    expect(view.host.querySelector(".topology-lens")).toBeNull();
    expect(dimmedDevices(view.host)).toEqual([]);
  });

  it("dims the 2-D view for a lens, keeps the layout, and stores the lens for the editor", async () => {
    mockTopology("2d", TAGGED);
    const view = render(page());
    roots.push(view.root);
    await settle();
    expect(view.host.querySelector(".topology-lens")).toBeTruthy();
    expect(lensButton(view.host, "Everything").getAttribute("aria-pressed")).toBe("true");
    expect(lensButton(view.host, "WAN").disabled).toBe(true);
    expect(dimmedDevices(view.host)).toEqual([]);
    const before = view.host.querySelector('g[data-device="ap-1"]')?.getAttribute("transform");

    act(() => lensButton(view.host, "Switching").click());
    expect(lensButton(view.host, "Switching").getAttribute("aria-pressed")).toBe("true");
    expect(dimmedDevices(view.host)).toEqual(["ap-1", "phone-9"]);
    expect(dimmedLinks(view.host)).toEqual(["l2", "l3", "l4"]);
    expect(view.host.querySelector('g[data-device="ap-1"]')?.getAttribute("transform")).toBe(before);
    expect(view.host.querySelector('[data-testid="lens-hint"]')?.textContent).toBe("2 of 4 devices");
    expect(JSON.parse(localStorage.getItem("nerdgram.lens") ?? "{}")).toEqual({ "Lab.mmd": "switching" });
    expect(JSON.parse(localStorage.getItem("nerdgram.layerView") ?? "{}")).toEqual({ "Lab.mmd": "l2" });

    act(() => lensButton(view.host, "Everything").click());
    expect(dimmedDevices(view.host)).toEqual([]);
    expect(dimmedLinks(view.host)).toEqual([]);
  });

  it("opens on the lens stored for the diagram and follows a pick made in the editor tab", async () => {
    localStorage.setItem("nerdgram.lens", JSON.stringify({ "Lab.mmd": "routing" }));
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab.mmd": "l3" }));
    mockTopology("2d", TAGGED);
    const view = render(page());
    roots.push(view.root);
    await settle();
    expect(lensButton(view.host, "Routing").getAttribute("aria-pressed")).toBe("true");
    expect(dimmedDevices(view.host)).toEqual(["phone-9"]);
    expect(dimmedLinks(view.host)).toEqual(["l1", "l4"]);

    localStorage.setItem("nerdgram.lens", JSON.stringify({ "Lab.mmd": "switching" }));
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab.mmd": "l2" }));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "nerdgram.lens" }));
      window.dispatchEvent(new StorageEvent("storage", { key: "nerdgram.layerView" }));
    });
    expect(lensButton(view.host, "Switching").getAttribute("aria-pressed")).toBe("true");
    expect(dimmedDevices(view.host)).toEqual(["ap-1", "phone-9"]);
  });

  it("passes the lens to the 3-D scene", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "webgl" ? ({} as WebGLRenderingContext) : null)) as never);
    localStorage.setItem("nerdgram.lens", JSON.stringify({ "Lab.mmd": "switching" }));
    localStorage.setItem("nerdgram.layerView", JSON.stringify({ "Lab.mmd": "l2" }));
    mockTopology("3d", TAGGED);
    const view = render(page());
    roots.push(view.root);
    await settle();
    await settle();
    expect(view.host.querySelector("canvas.topology-canvas")).toBeTruthy();
    const last = setDimmed.mock.calls.at(-1) as [string[], string[]] | undefined;
    expect(last?.[0].slice().sort()).toEqual(["ap-1", "phone-9"]);
    expect(last?.[1].slice().sort()).toEqual(["l2", "l3", "l4"]);

    act(() => lensButton(view.host, "Everything").click());
    expect(setDimmed.mock.calls.at(-1)).toEqual([[], []]);
  });

  it("opens a menu on a device and on a link in the 2-D view", async () => {
    mockTopology("2d", TAGGED);
    const { root, host } = render(page());
    await settle();
    rightClick(host.querySelector("[data-device='ap-1'] .topology-hit"));
    expect(menuLabels()).toEqual(["Show details"]);
    act(() => menuItem("Show details")!.click());
    expect(host.querySelector("section[aria-label='Device detail'] h2")?.textContent).toBe("AP-1");
    rightClick(host.querySelector("[data-link-hit='l3']"));
    expect(menuLabels()).toEqual(["Show details of core-sw", "Show details of AP-1"]);
    act(() => menuItem("Show details of core-sw")!.click());
    expect(rightClick(host.querySelector(".topology-flat")).defaultPrevented).toBe(false);
    act(() => root.unmount());
  });
});
