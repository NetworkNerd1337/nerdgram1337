/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { DashboardAutoRefresh } from "../src/components/DashboardAutoRefresh";

describe("auto-refresh label", () => {
  let root: Root;
  let host: HTMLDivElement;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
  });

  function render() {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root.render(<DashboardAutoRefresh choice="off" onChange={() => undefined} updatedAt={null} note={null} />);
    });
  }

  it("shows the icon and Auto-refresh to the left of Off, with a group name and tooltip", () => {
    render();
    const group = host.querySelector("[role='radiogroup']");
    const label = host.querySelector("#dashboard-auto-refresh-label");
    const text = host.querySelector(".auto-refresh-label-text");
    const icon = host.querySelector(".auto-refresh-icon");
    const firstSegment = host.querySelector(".auto-refresh-options label");
    expect(label).toBeTruthy();
    expect(icon).toBeTruthy();
    expect(text?.textContent).toBe("Auto-refresh");
    expect(label?.compareDocumentPosition(firstSegment as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group?.getAttribute("aria-labelledby")).toBe("dashboard-auto-refresh-label");
    expect(label?.getAttribute("title")).toBe("Auto-refresh the diagram list. Off by default; saved in this browser.");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(label?.querySelector("button")).toBeNull();
  });
});

describe("auto-refresh label contrast", () => {
  const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");

  function hex(value: string): [number, number, number] {
    return [1, 3, 5].map((start) => Number.parseInt(value.slice(start, start + 2), 16)) as [number, number, number];
  }

  function contrast(foreground: string, background: string): number {
    const lum = (value: string) => {
      const channels = hex(value).map((channel) => {
        const scaled = channel / 255;
        return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const [hi, lo] = [lum(foreground), lum(background)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  }

  function tokens(selector: string): Record<string, string> {
    const start = css.indexOf(selector);
    const block = css.slice(start, css.indexOf("}", start));
    return Object.fromEntries(
      [...block.matchAll(/(--[a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((match) => [match[1], match[2]]),
    );
  }

  it("keeps the label at least 4.5:1 on the pill in light and dark", () => {
    expect(css).toContain(".auto-refresh-label");
    expect(css).toMatch(/\.auto-refresh-label\s*\{[^}]*color:\s*var\(--ink-soft\)/);
    for (const theme of [tokens(":root {"), tokens('html[data-theme="dark"]')]) {
      expect(contrast(theme["--ink-soft"], theme["--bg-elevated"])).toBeGreaterThanOrEqual(4.5);
    }
  });
});
