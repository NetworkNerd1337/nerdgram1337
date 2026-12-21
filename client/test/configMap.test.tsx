/** @vitest-environment happy-dom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigMap } from "../src/pages/ConfigExplorerPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type ConfigMapHandle = { fit: () => void; zoom: (factor: number) => void; svg: () => string };

const fit = vi.hoisted(() => vi.fn(async () => {}));
const zoomBy = vi.hoisted(() => vi.fn());
const destroy = vi.hoisted(() => vi.fn());
const hitAt = vi.hoisted(() => vi.fn((): { kind: string; nodeId?: string } | null => null));
const toSvg = vi.hoisted(() => vi.fn(() => "<svg>map</svg>"));
const createMarkmap = vi.hoisted(() =>
  vi.fn(async () => ({
    map: { fit, zoomBy, destroy, hitAt, layoutPoint: (x: number, y: number) => [x, y] },
    engine: { toSvg },
  })),
);

vi.mock("../src/lib/markmapEngine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/markmapEngine")>()),
  createMarkmap,
}));

const box = {
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  top: 0,
  left: 0,
  right: 400,
  bottom: 300,
  toJSON: () => {},
} as unknown as DOMRect;

const resizeObs = vi.hoisted(() => ({ cb: null as ((entries: unknown[]) => void) | null }));
class ResizeObserver {
  constructor(cb: (entries: unknown[]) => void) {
    resizeObs.cb = cb;
  }
  observe = vi.fn();
  disconnect = vi.fn();
}
vi.stubGlobal("ResizeObserver", ResizeObserver as unknown);

const tree = {
  id: "root",
  label: "Router",
  children: [
    { id: "gi1", label: "interface GigabitEthernet0/1", children: [] },
    { id: "gi2", label: "interface GigabitEthernet0/2", children: [] },
  ],
};

const baseProps = {
  tree,
  expandLevel: 2,
  themeKey: "light",
  onSelect: vi.fn(),
};

let root: Root | null = null;
let capturedHandle: { current: ConfigMapHandle | null } | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(box);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  capturedHandle = null;
  document.body.innerHTML = "";
});

function render(overrides: Partial<typeof baseProps> = {}): Promise<Root> {
  const props = { ...baseProps, ...overrides };
  const handleRef = { current: null } as { current: ConfigMapHandle | null };
  let localRoot: Root | null = null;
  act(() => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    localRoot = createRoot(host);
    localRoot.render(<ConfigMap {...props} handleRef={handleRef} />);
    capturedHandle = handleRef;
  });
  root = localRoot ?? null;
  // Flush the dynamic markmap imports and the fit microtask.
  return new Promise((resolve) => setTimeout(() => resolve(localRoot!), 0));
}

describe("ConfigMap", () => {
  it("fits the map to the bounded viewport box on load", async () => {
    await render();

    expect(createMarkmap).toHaveBeenCalled();
    expect(fit).toHaveBeenCalled();
  });

  it("re-fits when the map box changes (window or sidebar resize)", async () => {
    await render();

    const callsBefore = fit.mock.calls.length;
    resizeObs.cb?.([{ target: document.querySelector(".config-map-svg"), contentRect: box }]);

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fit.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it("re-fits when Collapse all changes the expand level", async () => {
    const r = await render({ expandLevel: 2 });
    const callsBefore = fit.mock.calls.length;

    const collapseProps = { ...baseProps, expandLevel: 1 };
    const handleRef = { current: null } as { current: ConfigMapHandle | null };
    act(() => r.render(<ConfigMap {...collapseProps} handleRef={handleRef} />));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fit.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it("exposes fit and zoom on the handle for the Fit and zoom buttons", async () => {
    await render();

    expect(capturedHandle?.current).not.toBeNull();
    act(() => {
      capturedHandle!.current!.fit();
    });
    expect(fit).toHaveBeenCalled();
    act(() => {
      capturedHandle!.current!.zoom(1.2);
    });
    expect(zoomBy).toHaveBeenCalledWith(1.2);
    expect(capturedHandle!.current!.svg()).toBe("<svg>map</svg>");
  });

  it("builds the map from the tree at the chosen expand level", async () => {
    await render({ expandLevel: 3 });
    const call = createMarkmap.mock.calls.at(-1) as unknown as [SVGSVGElement, typeof tree, { expandLevel: number }];
    expect(call[1]).toBe(tree);
    expect(call[2].expandLevel).toBe(3);
  });

  it("selects the node under a click, and not a fold circle or empty space", async () => {
    const onSelect = vi.fn();
    await render({ onSelect });
    const svg = document.querySelector(".config-map-svg") as SVGSVGElement;
    const click = () => act(() => svg.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 20 })));

    hitAt.mockReturnValueOnce({ kind: "node", nodeId: "gi2" });
    click();
    expect(onSelect).toHaveBeenLastCalledWith("gi2");

    hitAt.mockReturnValueOnce({ kind: "toggle", nodeId: "gi1" });
    click();
    hitAt.mockReturnValueOnce(null);
    click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("destroys the map when it unmounts", async () => {
    const r = await render();
    act(() => r.unmount());
    root = null;
    expect(destroy).toHaveBeenCalled();
  });
});
