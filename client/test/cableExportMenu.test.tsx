/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { CableExportMenu, type CableExportId } from "../src/cable/CableExportMenu";

describe("cable export menu keyboard", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(props: { schedule?: boolean; pictureDisabled?: boolean } = {}) {
    const chosen: CableExportId[] = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<CableExportMenu {...props} pictureTitle="Pictures are off" onSelect={(id) => chosen.push(id)} />);
    });
    const button = [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Export");
    act(() => button?.click());
    return chosen;
  }

  const press = (key: string) =>
    act(() => {
      host?.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  const focused = () => document.activeElement?.textContent;

  it("walks past the picture-only items the schedule turns off", () => {
    const chosen = render({ schedule: true });
    expect(focused()).toBe("CSV");
    const seen: (string | null | undefined)[] = [];
    for (let step = 0; step < 9; step += 1) {
      press("ArrowDown");
      seen.push(focused());
    }
    expect(seen).toEqual(["JSON", "Mermaid", "SVG", "PNG", "PDF", "Print", "Labels", "Share (HTML)", "CSV"]);
    press("ArrowUp");
    expect(focused()).toBe("Share (HTML)");
    press("Enter");
    expect(chosen).toEqual(["html"]);
  });

  it("starts on the first item that is turned on", () => {
    render({ pictureDisabled: true });
    expect(focused()).toBe("CSV");
    press("ArrowDown");
    press("ArrowDown");
    expect(focused()).toBe("Mermaid");
    press("ArrowDown");
    expect(focused()).toBe("PDF");
  });
});
