/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { readFileSync } from "node:fs";
import path from "node:path";
import { useState } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Sidebar } from "../src/components/Sidebar";
import { EMPTY_BOOKMARKS } from "../src/lib/bookmarks";
import { removeRecent, type RecentEntry } from "../src/lib/recent";

vi.mock("../src/api", () => ({
  api: {
    thumbnail: vi.fn().mockResolvedValue({ mtimeMs: 0, cacheKey: null }),
    saveThumbnail: vi.fn().mockResolvedValue({}),
  },
}));

const initial: RecentEntry[] = [
  { path: "WAN.mmd", at: 3 },
  { path: "Sites/Atlanta.mmd", at: 2 },
];

function Harness({ start = initial }: { start?: RecentEntry[] }) {
  const [recent, setRecent] = useState(start);
  return (
    <MemoryRouter>
      <Sidebar
        tree={[]}
        bookmarks={EMPTY_BOOKMARKS}
        onBookmarks={() => undefined}
        knownPaths={new Set(recent.map((item) => item.path))}
        recent={recent}
        onClearRecent={() => setRecent([])}
        onRemoveRecent={(path) => setRecent((current) => removeRecent(current, path))}
        attentionCount={null}
        currentFolder=""
        search=""
        onSearch={() => undefined}
        onSelectFolder={() => undefined}
      />
    </MemoryRouter>
  );
}

function recentButton(): HTMLButtonElement {
  const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.startsWith("Recent"));
  if (!button) throw new Error("Recent button missing");
  return button as HTMLButtonElement;
}

describe("Recent dialog in the sidebar", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  function render(start?: RecentEntry[]) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<Harness start={start} />);
    });
  }

  it("stays open for an already empty list and for a filter with no matches", () => {
    render([]);
    const button = recentButton();
    button.focus();
    act(() => button.click());
    expect(document.querySelector("[role='dialog']")).toBeTruthy();
    expect(document.body.textContent).toContain("No recent items yet.");
    expect(document.body.textContent).not.toContain("No recent items match.");
    const head = document.querySelector(".dialog-head");
    const filter = document.querySelector("#recent-filter");
    expect(head?.querySelector("h3")?.textContent).toBe("Recent");
    expect(head?.querySelector("[aria-label='Close']")).toBeTruthy();
    expect(head?.contains(filter)).toBe(false);
    expect(filter?.getAttribute("aria-label")).toBe("Filter recent items");
  });

  it("keeps the close button centered in the header with a gap before the field", () => {
    const css = readFileSync(path.join(import.meta.dirname, "../src/index.css"), "utf8");
    expect(css).toMatch(/--dialog-gap:\s*0\.75rem/);
    expect(css).toMatch(/\.dialog-head\s*\{[^}]*align-items:\s*center/);
    expect(css).toMatch(/\.dialog-head\s*\{[^}]*margin-bottom:\s*var\(--dialog-gap\)/);
    const dark = css.match(/html\[data-theme="dark"\]\s*\{([^}]*)\}/);
    expect(dark?.[1]).not.toContain("--dialog-gap");
  });

  it("removes one item, keeps the dialog open, and updates the count", () => {
    render();
    act(() => recentButton().click());
    expect(recentButton().textContent).toContain("(2)");
    const remove = document.querySelector<HTMLButtonElement>("[aria-label='Remove WAN from Recent']");
    act(() => remove?.click());
    expect(document.querySelector("[role='dialog']")).toBeTruthy();
    expect(document.body.textContent).toContain("Atlanta");
    expect(document.body.textContent).not.toContain("WAN.mmd");
    expect(recentButton().textContent).toBe("Recent (1)");
  });

  it("closes when the last item is removed and returns focus to Recent", () => {
    render([{ path: "WAN.mmd", at: 1 }]);
    const button = recentButton();
    button.focus();
    act(() => button.click());
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Remove WAN from Recent']")?.click());
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(document.activeElement).toBe(recentButton());
    expect(recentButton().textContent).toBe("Recent");
  });

  it("closes on Clear all and returns focus to Recent", () => {
    render();
    const button = recentButton();
    button.focus();
    act(() => button.click());
    const clear = [...document.querySelectorAll("button")].find((item) => item.textContent === "Clear all");
    act(() => clear?.click());
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(document.activeElement).toBe(recentButton());
    expect(recentButton().textContent).toBe("Recent");
  });

  it("keeps the dialog open when the filter matches nothing", () => {
    render();
    act(() => recentButton().click());
    const filter = document.querySelector<HTMLInputElement>("#recent-filter");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(filter, "zzzz-no-match");
      filter?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("No recent items match.");
    expect(document.querySelector("[role='dialog']")).toBeTruthy();
    expect(recentButton().textContent).toContain("(2)");
  });
});
