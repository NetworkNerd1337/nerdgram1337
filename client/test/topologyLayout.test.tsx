/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { TopologyPage } from "../src/pages/TopologyPage";
import * as scene from "../src/topology/scene";
import { TOPOLOGY_SIDE_KEY } from "../src/lib/topologySplit";
import { drawingBufferSize } from "../src/topology/viewport";

const topology = vi.hoisted(() => vi.fn());
const mountTopologyScene = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      topology,
      readFile: vi.fn(async () => ({ path: "Lab.mmd", name: "Lab.mmd", content: "", mtimeMs: 0, size: 0, hash: "" })),
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ version: 1, items: [] })),
      templates: vi.fn(async () => ({ templates: [] })),
    },
  };
});

vi.mock("../src/topology/scene", async () => {
  const actual = await vi.importActual<typeof import("../src/topology/scene")>("../src/topology/scene");
  return { ...actual, mountTopologyScene };
});

type Device = {
  id: string;
  name: string;
  platform: string;
  capability: string;
  capabilityClass: string;
  managementIp: string;
  software: string;
  source: boolean;
};

function capture(neighbors: number) {
  const devices: Device[] = [
    {
      id: "core",
      name: "core-sw",
      platform: "C9300",
      capability: "Switch",
      capabilityClass: "switch",
      managementIp: "10.0.0.1",
      software: "17.9.4",
      source: true,
    },
  ];
  const links = [];
  for (let index = 1; index <= neighbors; index += 1) {
    const id = `n${String(index).padStart(4, "0")}`;
    devices.push({
      id,
      name: id,
      platform: "C9300",
      capability: "Switch",
      capabilityClass: "switch",
      managementIp: `10.1.${index % 200}.1`,
      software: "17.9.4",
      source: false,
    });
    links.push({
      id: `l${index}`,
      localDevice: "core",
      localPort: `Gi1/0/${index}`,
      remoteDevice: id,
      remotePort: "Gi1/0/1",
      mtu: "1500",
    });
    if (index % 5 === 0) {
      links.push({
        id: `p${index}`,
        localDevice: "core",
        localPort: `Gi2/0/${index}`,
        remoteDevice: id,
        remotePort: "Gi1/0/2",
        mtu: "1500",
      });
    }
  }
  return { devices, links };
}

function render(node: ReactNode): { root: Root; host: HTMLDivElement } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { root, host };
}

function page() {
  return render(
    <MemoryRouter initialEntries={["/topology/Campus.mmd"]}>
      <CommandPaletteRoot>
        <Routes>
          <Route path="/topology/*" element={<TopologyPage />} />
        </Routes>
      </CommandPaletteRoot>
    </MemoryRouter>,
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function wheel(deltaY: number, modifier?: "ctrl" | "meta"): WheelEvent {
  const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
  if (modifier === "ctrl") Object.defineProperty(event, "ctrlKey", { value: true });
  if (modifier === "meta") Object.defineProperty(event, "metaKey", { value: true });
  return event;
}

describe("topology layout", () => {
  const clean: Array<() => void> = [];
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  let clientWidth: PropertyDescriptor | undefined;
  let clientHeight: PropertyDescriptor | undefined;

  beforeEach(() => {
    localStorage.clear();
    clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 960 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 540 });
    HTMLElement.prototype.getBoundingClientRect = function () {
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1920,
        bottom: 1080,
        width: 1920,
        height: 1080,
        toJSON() {
          return {};
        },
      };
    };
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      if (type === "webgl" || type === "webgl2") return {} as WebGLRenderingContext;
      return originalGetContext.call(this, type as "2d", ...(args as []));
    } as typeof HTMLCanvasElement.prototype.getContext;
    mountTopologyScene.mockImplementation(async (canvas: HTMLCanvasElement) => {
      const parent = canvas.parentElement;
      const size = drawingBufferSize(parent?.clientWidth ?? 0, parent?.clientHeight ?? 0);
      if (!size) throw new Error("The diagram area has no size.");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = "#224488";
        context.fillRect(0, 0, Math.min(8, size.width), Math.min(8, size.height));
      }
      canvas.dataset.drew = "1";
      return {
        resize: () => {
          const next = drawingBufferSize(parent?.clientWidth ?? 0, parent?.clientHeight ?? 0);
          if (!next) return false;
          canvas.width = next.width;
          canvas.height = next.height;
          return true;
        },
        fit: () => undefined,
        zoomBy: (factor: number) => {
          canvas.dataset.zoom = String(factor);
        },
        panBy: (x: number, y: number) => {
          canvas.dataset.pan = `${x},${y}`;
        },
        setAutoRotate: () => undefined,
        setPresentation: () => undefined,
        setShowLabels: () => undefined,
        setShowPorts: () => undefined,
        setPulses: () => undefined,
        setShortNames: () => undefined,
        setSelection: () => undefined,
        setTopView: () => undefined,
        setColors: () => undefined,
        dispose: () => undefined,
      };
    });
  });

  afterEach(() => {
    while (clean.length > 0) clean.pop()?.();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    if (clientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", clientWidth);
    if (clientHeight) Object.defineProperty(HTMLElement.prototype, "clientHeight", clientHeight);
    document.body.innerHTML = "";
    localStorage.clear();
  });

  it("draws a 50-neighbor capture in the normal tab at a non-zero canvas size", async () => {
    const model = capture(50);
    topology.mockResolvedValue({ path: "Campus.mmd", file: "Campus.topology.json", view: "3d", warning: "", fresh: true, model });
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    expect(scene.mountTopologyScene).toBe(mountTopologyScene);
    const canvas = view.host.querySelector("canvas") as HTMLCanvasElement;
    expect(mountTopologyScene).toHaveBeenCalled();
    expect(canvas).toBeTruthy();
    expect(canvas.width).toBe(960);
    expect(canvas.height).toBeGreaterThan(0);
    expect(canvas.dataset.drew).toBe("1");
    expect(view.host.querySelector(".topology-flat")).toBeNull();
    expect(view.host.querySelector(".topology-side")).toBeTruthy();
    expect(view.host.querySelector('[role="alert"]')).toBeNull();
    expect(view.host.textContent).toContain("50 neighbors");
    expect(view.host.ownerDocument.fullscreenElement).toBeFalsy();
  });

  it("shows the real error and waits for Switch to 2-D", async () => {
    topology.mockResolvedValue({
      path: "Campus.mmd",
      file: "Campus.topology.json",
      view: "3d",
      warning: "",
      fresh: true,
      model: capture(10),
    });
    mountTopologyScene.mockRejectedValueOnce(new Error("WebGL context creation failed"));
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    expect(view.host.textContent).toContain("3-D view couldn't render: WebGL context creation failed");
    expect(view.host.querySelector(".topology-flat")).toBeNull();
    const button = [...view.host.querySelectorAll("button")].find((item) => item.textContent === "Switch to 2-D");
    expect(button).toBeTruthy();
    act(() => button?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(view.host.querySelector(".topology-flat")).toBeTruthy();
    expect(view.host.textContent).not.toContain("3-D view couldn't render");
  });

  it("scrolls the diagram and the details panel on their own, and zooms with Ctrl or Cmd", async () => {
    topology.mockResolvedValue({
      path: "Campus.mmd",
      file: "Campus.topology.json",
      view: "2d",
      warning: "",
      fresh: true,
      model: capture(12),
    });
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    const diagram = view.host.querySelector(".topology-diagram-scroll") as HTMLElement;
    const side = view.host.querySelector(".topology-side") as HTMLElement;
    const stage = view.host.querySelector(".topology-stage") as HTMLElement;
    diagram.scrollTop = 30;
    side.scrollTop = 80;
    expect(diagram.scrollTop).toBe(30);
    expect(side.scrollTop).toBe(80);
    const sized = view.host.querySelector(".topology-scroll-size") as HTMLElement;
    expect(sized.style.width).toBe("100%");
    await act(async () => {
      stage.dispatchEvent(wheel(100));
    });
    expect(sized.style.width).toBe("100%");
    await act(async () => {
      stage.dispatchEvent(wheel(-100, "ctrl"));
    });
    expect(sized.style.width).toBe("110%");
    expect(view.host.textContent).toContain("Hold Ctrl or Cmd and scroll, or pinch, to zoom");
  });

  it("pans a 3-D view on a plain wheel and zooms when Ctrl is held", async () => {
    topology.mockResolvedValue({
      path: "Campus.mmd",
      file: "Campus.topology.json",
      view: "3d",
      warning: "",
      fresh: true,
      model: capture(10),
    });
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    const stage = view.host.querySelector(".topology-stage") as HTMLElement;
    const canvas = view.host.querySelector("canvas") as HTMLCanvasElement;
    await act(async () => {
      stage.dispatchEvent(wheel(40));
    });
    expect(canvas.dataset.pan).toBe("0,40");
    expect(canvas.dataset.zoom).toBeUndefined();
    await act(async () => {
      stage.dispatchEvent(wheel(-20, "meta"));
    });
    expect(canvas.dataset.zoom).toBe(String(1.1));
  });

  it("remembers a keyboard resize and does not change the selection", async () => {
    topology.mockResolvedValue({
      path: "Campus.mmd",
      file: "Campus.topology.json",
      view: "2d",
      warning: "",
      fresh: true,
      model: capture(4),
    });
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    const neighbor = [...view.host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "n0001");
    act(() => neighbor?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(view.host.textContent).toContain("10.1.1.1");
    const separator = view.host.querySelector('[role="separator"]') as HTMLElement;
    expect(separator.getAttribute("aria-valuenow")).toBe("1632");
    act(() => {
      separator.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 400 }));
      separator.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(localStorage.getItem(TOPOLOGY_SIDE_KEY)).toBe("264");
    expect(view.host.textContent).toContain("10.1.1.1");
    const body = view.host.querySelector(".topology-body") as HTMLElement;
    act(() => {
      separator.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 1000, pointerId: 1 }));
      separator.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 900, pointerId: 1 }));
      separator.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 900, pointerId: 1 }));
    });
    expect(Number(localStorage.getItem(TOPOLOGY_SIDE_KEY))).toBeGreaterThan(280);
    expect(body.style.getPropertyValue("--topology-side-width")).not.toBe("280px");
    act(() => separator.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(localStorage.getItem(TOPOLOGY_SIDE_KEY)).toBe("280");
  });

  it("puts view controls on the left and the global buttons on the right", async () => {
    topology.mockResolvedValue({
      path: "Campus.mmd",
      file: "Campus.topology.json",
      view: "3d",
      warning: "",
      fresh: true,
      model: capture(2),
    });
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    const toolbar = view.host.querySelector(".topology-toolbar") as HTMLElement;
    expect(toolbar.firstElementChild?.className).toContain("topology-toggles");
    expect(toolbar.lastElementChild?.className).toContain("header-actions");
    const names = [...toolbar.querySelectorAll(".header-actions button, .header-actions a")].map((item) =>
      (item.getAttribute("aria-label") || item.textContent || "").trim(),
    );
    expect(names[0]).toBe("Docs");
    expect(names[1]).toContain("Support");
    expect(names.at(-2)?.startsWith("Commands")).toBe(true);
    expect(names.at(-1)).toBe("Back to diagram");
    expect(toolbar.querySelector(".topology-toggles")?.textContent).toContain("3-D view");
    expect(toolbar.querySelector(".topology-toggles button")?.textContent).toBe("3-D view");
  });

  it("keeps the same split in presentation, with the panel at the top of the page", async () => {
    topology.mockResolvedValue({
      path: "Campus.mmd",
      file: "Campus.topology.json",
      view: "3d",
      warning: "",
      fresh: true,
      model: capture(8),
    });
    const view = page();
    clean.push(() => view.root.unmount());
    await flush();
    const canvas = view.host.querySelector("canvas") as HTMLCanvasElement;
    canvas.dataset.zoom = "kept";
    const present = [...view.host.querySelectorAll("button")].find((button) => button.textContent === "Presentation");
    act(() => present?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const pageEl = view.host.querySelector(".topology-page") as HTMLElement;
    const toolbar = view.host.querySelector(".topology-toolbar") as HTMLElement;
    const side = view.host.querySelector(".topology-side") as HTMLElement;
    const body = view.host.querySelector(".topology-body") as HTMLElement;
    expect(pageEl.className).toContain("is-presenting");
    expect(toolbar.hidden).toBe(true);
    expect(side.hidden).toBe(false);
    expect(body.firstElementChild?.className).toContain("topology-stage");
    expect(side.parentElement).toBe(body);
    expect(view.host.querySelector(".topology-exit")?.textContent).toBe("Exit presentation");
    const back = view.host.querySelector(".topology-back") as HTMLButtonElement;
    expect(back.textContent).toBe("Back to diagram");
    expect(toolbar.contains(back)).toBe(false);
    expect(canvas.isConnected).toBe(true);
    expect(canvas.dataset.zoom).toBe("kept");
    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    expect(css).toContain("height: 100dvh");
    expect(css).not.toMatch(/\.topology-page\.is-presenting \.topology-side[\s\S]{0,120}display:\s*none/);
    expect(css).toMatch(/\.topology-page\.is-presenting \.topology-toolbar\s*\{[^}]*display:\s*none/);
    const exit = view.host.querySelector(".topology-exit") as HTMLButtonElement;
    act(() => exit.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(toolbar.hidden).toBe(false);
    expect(canvas.dataset.zoom).toBe("kept");
  });
});
