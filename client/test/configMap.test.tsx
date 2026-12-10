/** @vitest-environment happy-dom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigMap } from "../src/pages/ConfigExplorerPage";

type ConfigMapHandle = { fit: () => void; zoom: (factor: number) => void };

const fit = vi.hoisted(() => vi.fn(async () => {}));
const rescale = vi.hoisted(() => vi.fn());
const destroy = vi.hoisted(() => vi.fn());
const createMap = vi.hoisted(() => vi.fn(() => ({ fit, rescale, destroy })));
const transform = vi.hoisted(() => vi.fn(() => ({ root: {} })));

vi.mock("markmap-view", () => ({
  Markmap: { create: createMap },
}));
vi.mock("markmap-lib/no-plugins", () => ({
  Transformer: vi.fn(function _Transformer() {
    this.transform = transform;
  }),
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

const markdown = "# Router\n- interface GigabitEthernet0/1\n  description uplink\n- interface GigabitEthernet0/2\n  description downlink";

const baseProps = {
  markdown,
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

    expect(createMap).toHaveBeenCalled();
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
    act(() => capturedHandle!.current!.fit());
    expect(fit).toHaveBeenCalled();
    act(() => capturedHandle!.current!.zoom(1.2));
    expect(rescale).toHaveBeenCalled();
  });
});
