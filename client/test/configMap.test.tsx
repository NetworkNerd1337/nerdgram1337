/** @vitest-environment happy-dom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigMap, type ConfigMapHandle } from "../src/components/ConfigMap";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fit = vi.hoisted(() => vi.fn(async () => {}));
const zoomBy = vi.hoisted(() => vi.fn());
const destroy = vi.hoisted(() => vi.fn());
const expandAll = vi.hoisted(() => vi.fn());
const foldAll = vi.hoisted(() => vi.fn());
const hitAt = vi.hoisted(() => vi.fn((): { kind: string; nodeId?: string } | null => null));
const toSvg = vi.hoisted(() => vi.fn(() => "<svg>map</svg>"));
/** The last map built: its d3 zoom listeners and Markmap event listeners, so a test can play a gesture or a fold. */
const live = vi.hoisted(() => ({
  zoomListeners: new Map<string, ((event: { sourceEvent?: unknown }) => void) | null>(),
  events: new Map<string, Set<() => void>>(),
  folded: new Set<string>(),
}));
const createMarkmap = vi.hoisted(() =>
  vi.fn(async (_svg: SVGSVGElement, _item: unknown, options: { signal?: AbortSignal; foldedIds?: Iterable<string> }) => {
    if (options.signal?.aborted) {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }
    live.zoomListeners = new Map();
    live.events = new Map();
    live.folded = new Set(options.foldedIds ?? []);
    const map = {
      fit,
      zoomBy,
      destroy,
      hitAt,
      expandAll,
      foldAll,
      foldedIds: live.folded,
      layoutPoint: (x: number, y: number) => [x, y],
      zoomBehavior: {
        on: (name: string, listener: ((event: { sourceEvent?: unknown }) => void) | null) => {
          live.zoomListeners.set(name, listener);
        },
      },
      on: (type: string, listener: () => void) => {
        const set = live.events.get(type) ?? new Set();
        set.add(listener);
        live.events.set(type, set);
        return () => set.delete(listener);
      },
    };
    return { map, engine: { toSvg } };
  }),
);

/** Play what d3-zoom sends at the start of a wheel or drag. */
function gesture() {
  for (const listener of live.zoomListeners.values()) listener?.({ sourceEvent: new Event("wheel") });
}

function resize() {
  resizeObs.cb?.([{ target: document.querySelector(".config-map-svg"), contentRect: box }]);
}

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
  foldedIds: undefined as string[] | undefined,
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

  it("keeps the user's zoom and pan when the box resizes after a wheel or drag", async () => {
    await render();
    gesture();
    const callsBefore = fit.mock.calls.length;
    resize();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fit.mock.calls.length).toBe(callsBefore);

    // Fit hands the view back to the app, so the next resize refits again.
    act(() => {
      capturedHandle!.current!.fit();
    });
    const afterFit = fit.mock.calls.length;
    resize();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fit.mock.calls.length).toBeGreaterThan(afterFit);
  });

  it("does not shrink the tree back into the box after a branch opens or a zoom button", async () => {
    await render();
    for (const listener of live.events.get("fold") ?? []) listener();
    const callsBefore = fit.mock.calls.length;
    resize();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fit.mock.calls.length).toBe(callsBefore);

    act(() => {
      capturedHandle!.current!.fit();
      capturedHandle!.current!.zoom(1.2);
    });
    const afterZoom = fit.mock.calls.length;
    resize();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fit.mock.calls.length).toBe(afterZoom);
  });

  it("aborts a build that a newer one replaced, so the old map never takes the zoom listeners", async () => {
    let releaseFirst: () => void = () => {};
    createMarkmap.mockImplementationOnce(
      (async (...args: Parameters<typeof createMarkmap>) => {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        return createMarkmap.getMockImplementation()!(...args);
      }) as typeof createMarkmap,
    );
    const r = await render({ expandLevel: 2 });
    const handleRef = { current: null } as { current: ConfigMapHandle | null };
    act(() => r.render(<ConfigMap {...baseProps} expandLevel={3} handleRef={handleRef} />));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const first = createMarkmap.mock.calls[0]![2];
    const second = createMarkmap.mock.calls[1]![2];
    expect(first.signal?.aborted).toBe(true);
    expect(second.signal?.aborted).toBe(false);
    releaseFirst();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The late first build saw its signal and built nothing, so nothing was destroyed.
    expect(destroy).not.toHaveBeenCalled();
    expect(handleRef.current).not.toBeNull();
  });

  it("opens with the given closed branches and keeps the user's branches when the theme changes", async () => {
    const r = await render({ foldedIds: ["gi1"] });
    expect([...(createMarkmap.mock.calls.at(-1)![2].foldedIds ?? [])]).toEqual(["gi1"]);
    live.folded.clear();
    live.folded.add("gi2");
    const handleRef = { current: null } as { current: ConfigMapHandle | null };
    act(() => r.render(<ConfigMap {...baseProps} themeKey="dark" handleRef={handleRef} />));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...(createMarkmap.mock.calls.at(-1)![2].foldedIds ?? [])]).toEqual(["gi2"]);
    expect(handleRef.current?.foldedIds()).toEqual(["gi2"]);
  });

  it("expands and collapses the whole tree from the handle", async () => {
    await render();
    act(() => {
      capturedHandle!.current!.expandAll();
      capturedHandle!.current!.collapseAll();
    });
    expect(expandAll).toHaveBeenCalled();
    expect(foldAll).toHaveBeenCalled();
  });

  it("destroys the map when it unmounts", async () => {
    const r = await render();
    act(() => r.unmount());
    root = null;
    expect(destroy).toHaveBeenCalled();
  });
});
