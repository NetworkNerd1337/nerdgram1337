/**
 * @vitest-environment happy-dom
 */
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { usePreviewViewport } from "../src/hooks/usePreviewViewport";
import { readableFit } from "../src/lib/viewTransform";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200"></svg>`;
const tall = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 800" width="200" height="800"></svg>`;

function Harness({ markup }: { markup: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const preview = usePreviewViewport(markup, stageRef, canvasRef);
  return (
    <>
      <span data-testid="zoom">{preview.ready ? String(preview.pct) : ""}</span>
      <span data-testid="place">{`${preview.camera.view.x},${preview.camera.view.y},${preview.camera.view.scale}`}</span>
      <button type="button" aria-label="Fit diagram to view" onClick={() => preview.camera.reset()}>
        Fit
      </button>
      <button type="button" aria-label="Zoom in" onClick={() => preview.camera.zoomAtPoint({ x: 40, y: 20 }, 1.5)}>
        Zoom
      </button>
      <button type="button" aria-label="Pan" onClick={() => preview.camera.pan(80, 50)}>
        Pan
      </button>
      <div ref={stageRef} data-testid="stage">
        <div ref={canvasRef} dangerouslySetInnerHTML={{ __html: markup }} />
      </div>
    </>
  );
}

describe("editor Fit", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    // @ts-expect-error test stub
    delete globalThis.ResizeObserver;
  });

  function installLayout(width: number, height: number) {
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this instanceof HTMLElement && this.dataset.testid === "stage") {
        return {
          x: 0,
          y: 0,
          left: 0,
          top: 0,
          right: width,
          bottom: height,
          width,
          height,
          toJSON() {
            return {};
          },
        } as DOMRect;
      }
      return originalRect.call(this);
    };
    class Observer {
      private callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe(target: Element) {
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = Observer as unknown as typeof ResizeObserver;
  }

  async function render(markup = svg) {
    installLayout(800, 600);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<Harness markup={markup} />);
    });
  }

  function click(label: string) {
    const button = [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === label);
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  function place(): { x: number; y: number; scale: number; pct: string } {
    const [x, y, scale] = (host?.querySelector("[data-testid='place']")?.textContent ?? "").split(",").map(Number);
    return { x, y, scale, pct: host?.querySelector("[data-testid='zoom']")?.textContent ?? "" };
  }

  it("clicks Fit after a zoom and a pan and recentres on the fitted scale", async () => {
    await render();
    const fitted = readableFit({ width: 800, height: 600 }, { width: 400, height: 200 }, 0);
    const before = place();
    expect(before.pct).toBe(String(Math.round(fitted.view.scale * 100)));
    expect(before.x).toBeCloseTo(0, 5);
    expect(before.y).toBeCloseTo(0, 5);
    click("Zoom");
    click("Pan");
    const zoomed = place();
    expect(Number(zoomed.pct)).toBeGreaterThan(Number(before.pct));
    expect(zoomed.x).not.toBeCloseTo(0, 3);
    click("Fit");
    const after = place();
    expect(after.pct).toBe(before.pct);
    expect(after.x).toBeCloseTo(fitted.view.x, 5);
    expect(after.y).toBeCloseTo(fitted.view.y, 5);
    expect(after.scale).toBeCloseTo(fitted.view.scale, 5);
  });

  it("fits again after the diagram size changes", async () => {
    await render();
    click("Zoom");
    await act(async () => {
      root?.render(<Harness markup={tall} />);
    });
    click("Fit");
    const fitted = readableFit({ width: 800, height: 600 }, { width: 200, height: 800 }, 0);
    const after = place();
    expect(after.pct).toBe(String(Math.round(fitted.view.scale * 100)));
    expect(after.x).toBeCloseTo(0, 5);
    expect(after.y).toBeCloseTo(0, 5);
  });

  it("keeps the Present label inside its button so it cannot cover Fit", () => {
    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    expect(css).toContain(".preview-present {\n  position: relative;\n}");
    const label = css.slice(css.indexOf(".preview-toolbar.is-single-row .preview-present-label {"), css.indexOf(".preview-toolbar select {"));
    expect(label).toContain("pointer-events: none");
    expect(label).toContain("position: absolute");
  });
});
