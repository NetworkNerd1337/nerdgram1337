/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { DiagramToolsMenu } from "../src/components/DiagramToolsMenu";
import { EditorsPage } from "../src/pages/EditorsPage";
import { TopologyPage } from "../src/pages/TopologyPage";
import { editorAfterTopologyWrite } from "../src/lib/topologyDisk";
import { parallelShift } from "../src/topology/layout";
import { layoutTopology } from "../src/topology/layout";
import { pointerDragged } from "../src/topology/scene";

const editors = vi.hoisted(() => vi.fn());
const topology = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      editors,
      topology,
      readFile: vi.fn(async () => ({ path: "Lab.mmd", name: "Lab.mmd", content: "", mtimeMs: 0, size: 0, hash: "" })),
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ version: 1, items: [] })),
      templates: vi.fn(async () => ({ templates: [] })),
    },
  };
});

const model = {
  devices: [
    { id: "core", name: "core-sw", platform: "C9300", capability: "Router", capabilityClass: "router", managementIp: "", software: "", source: true },
    { id: "dist", name: "dist-sw", platform: "C9300", capability: "Switch", capabilityClass: "switch", managementIp: "10.1.1.2", software: "17.9.4", source: false },
  ],
  links: [
    { id: "l1", localDevice: "core", localPort: "Gi1/0/1", remoteDevice: "dist", remotePort: "Gi1/0/2", mtu: "1500" },
    { id: "l2", localDevice: "core", localPort: "Gi1/0/2", remoteDevice: "dist", remotePort: "Gi1/0/3", mtu: "" },
  ],
};

const cdpSource = `---
nerdgram:
  source:
    file: Campus.cdp
    format: cdp
    shape: links
    mapping:
      localDevice: Local Device
      localPort: Local Port
      remoteDevice: Remote Device
      remotePort: Remote Port
    direction: LR
    grouping: true
    diagramType: flowchart
  topology: Campus.topology.json
---
flowchart LR
  core --> dist
`;

function render(node: ReactNode): { root: Root; host: HTMLDivElement } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { root, host };
}

describe("quadrant", () => {
  const clean: Array<() => void> = [];
  afterEach(() => {
    while (clean.length > 0) clean.pop()?.();
    document.body.innerHTML = "";
  });

  it("lays the same devices out the same way every time", () => {
    const nodes = model.devices.map((device) => ({ id: device.id, source: device.source }));
    const first = layoutTopology(nodes, model.links);
    const second = layoutTopology(nodes, model.links);
    expect(first.get("dist")).toEqual(second.get("dist"));
  });

  it("offers topology actions only for CDP or LLDP diagrams that are not templates", () => {
    const props = {
      path: "Campus.mmd",
      readOnly: false,
      loaded: true,
      previewRef: { current: null },
      svgMark: "",
      onSource: () => undefined,
      onSuggest: () => undefined,
      onLink: () => undefined,
      onLinks: () => undefined,
    };
    const shown = render(<DiagramToolsMenu {...props} source={cdpSource} showTopology hasTopology />);
    clean.push(() => shown.root.unmount());
    act(() => {
      shown.host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(shown.host.textContent).toContain("3-D view");
    expect(shown.host.textContent).toContain("2-D view");
    expect(shown.host.textContent).toContain("Remove 3-D/2-D view");
    shown.root.unmount();

    const hidden = render(<DiagramToolsMenu {...props} source={"flowchart LR\n  A-->B\n"} />);
    clean.push(() => hidden.root.unmount());
    act(() => {
      hidden.host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(hidden.host.textContent).not.toContain("3-D view");
    expect(hidden.host.textContent).not.toContain("Remove 3-D/2-D view");
  });

  it("lists who is editing, including a stale lock", async () => {
    editors.mockResolvedValue({
      editors: [
        { path: "Sites/Core.mmd", instanceName: "Lab", hostname: "lab-host", instanceId: "a", appVersion: "3.5.0", acquiredAt: "2026-12-03T12:00:00.000Z", stale: false },
        { path: "Sites/Edge.mmd", instanceName: "Bench", hostname: "", instanceId: "b", acquiredAt: "2026-12-01T00:00:00.000Z", stale: true },
      ],
    });
    const view = render(
      <MemoryRouter initialEntries={["/editing"]}>
        <CommandPaletteRoot>
          <EditorsPage />
        </CommandPaletteRoot>
      </MemoryRouter>,
    );
    clean.push(() => view.root.unmount());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(view.host.textContent).toContain("Sites/Core");
    expect(view.host.textContent).toContain("Lab");
    expect(view.host.textContent).toContain("Stale");
    expect(view.host.textContent).toContain("Editing");
    const headers = [...view.host.querySelectorAll(".editors-table th")].map((cell) => cell.textContent);
    expect(headers).toEqual(["File", "Instance", "Release", "Opened", "State"]);
    const releases = [...view.host.querySelectorAll(".editors-table tbody tr")].map((row) => row.children[2]?.textContent);
    // A lock from 3.2.10 or earlier records no release.
    expect(releases).toEqual(["3.5.0", "Older release"]);
  });

  it("falls back to 2-D without WebGL, toggles presentation, and refits", async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof original;
    topology.mockResolvedValue({ path: "Campus.mmd", file: "Campus.topology.json", view: "3d", warning: "", fresh: true, model });
    const view = render(
      <MemoryRouter initialEntries={["/topology/Campus.mmd"]}>
        <CommandPaletteRoot>
          <Routes>
            <Route path="/topology/*" element={<TopologyPage />} />
          </Routes>
        </CommandPaletteRoot>
      </MemoryRouter>,
    );
    clean.push(() => {
      HTMLCanvasElement.prototype.getContext = original;
      view.root.unmount();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(view.host.textContent).toContain("3-D view couldn't render: WebGL is not available.");
    expect(view.host.querySelector(".topology-flat")).toBeNull();
    const switchView = [...view.host.querySelectorAll("button")].find((button) => button.textContent === "Switch to 2-D");
    act(() => switchView?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(view.host.querySelector(".topology-flat")).toBeTruthy();
    const swatch = view.host.querySelector(".topology-swatch") as HTMLElement;
    expect(swatch.style.background).toContain("var(--topo-router)");
    const present = [...view.host.querySelectorAll("button")].find((button) => button.textContent === "Presentation");
    act(() => present?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(view.host.querySelector(".topology-page")?.className).toContain("is-presenting");
    const stage = view.host.querySelector(".topology-stage") as HTMLElement;
    stage.requestFullscreen = vi.fn(async () => undefined);
    document.exitFullscreen = vi.fn(async () => undefined);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "f" }));
    });
    expect(stage.requestFullscreen).toHaveBeenCalled();
    const neighbor = [...view.host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "dist-sw");
    act(() => neighbor?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(view.host.textContent).toContain("10.1.1.2");
    expect(view.host.textContent).toContain("MTU 1500");
  });

  it("keeps pending editor text and takes the new disk baseline after a topology write", () => {
    const disk = {
      content: "---\nnerdgram:\n  topology: Campus.topology.json\n---\nflowchart LR\n  A-->B\n",
      mtimeMs: 20,
      hash: "disk-hash",
    };
    const editor = "---\nnerdgram:\n  topology: Campus.topology.json\n---\nflowchart LR\n  A-->B\n  extra\n";
    const adopted = editorAfterTopologyWrite(editor, disk, "Campus.mmd");
    expect(adopted.baseline).toEqual({ mtimeMs: 20, hash: "disk-hash" });
    expect(adopted.content).toContain("extra");
    expect(adopted.content).toContain("Campus.topology.json");
    expect(adopted.content).not.toBe(disk.content);
    const hostile = editorAfterTopologyWrite(editor, { ...disk, content: disk.content.replace("Campus.topology.json", "Net/Plain.mmd") }, "Campus.mmd");
    expect(hostile.content).not.toContain("Plain.mmd");
  });

  it("ignores a click that ends a drag and separates parallel links", () => {
    expect(pointerDragged({ x: 0, y: 0 }, { x: 2, y: 1 })).toBe(false);
    expect(pointerDragged({ x: 0, y: 0 }, { x: 8, y: 0 })).toBe(true);
    const shift = parallelShift({ x: 0, y: 0 }, { x: 4, y: 0 }, 0, 2);
    const other = parallelShift({ x: 0, y: 0 }, { x: 4, y: 0 }, 1, 2);
    expect(shift.y).not.toBe(0);
    expect(shift.y).not.toBe(other.y);
  });

  it("keeps three out of the main app entry", () => {
    const app = readFileSync(path.resolve("src/App.tsx"), "utf8");
    const scene = readFileSync(path.resolve("src/topology/scene.ts"), "utf8");
    expect(app).toContain('import("./pages/TopologyPage")');
    expect(app).not.toContain('from "three"');
    expect(scene).toContain('import("three")');
    expect(scene).not.toContain('from "three"');
  });
});
