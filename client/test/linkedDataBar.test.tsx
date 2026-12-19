/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { LinkedDataBar, type LinkedGroup } from "../src/components/LinkedDataBar";

function group(overrides: Partial<LinkedGroup> = {}): LinkedGroup {
  return {
    id: "cable",
    one: "Cable map",
    many: "Cable maps",
    chip: "Cable map",
    docs: [{ path: "Lab/North.cablemap.json", name: "North", missing: false }],
    href: (path) => `/cables/${path}`,
    unlinkReady: true,
    unlinkTitle: "Unlink this cable map",
    labels: null,
    addLabel: "Add from cable map",
    checks: [],
    checksLabel: "Cable map checks",
    ...overrides,
  };
}

describe("linked data bar", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(groups: LinkedGroup[], readOnly = false) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <LinkedDataBar groups={groups} readOnly={readOnly} />
        </MemoryRouter>,
      );
    });
    return host;
  }

  const chip = (id = "cable") => host?.querySelector<HTMLButtonElement>(`[data-testid="${id}-link-chip"] button.linked-chip`) ?? null;

  it("renders nothing when no kind has a linked document", () => {
    render([group({ docs: [] }), group({ id: "circuit", docs: [] })]);
    expect(host?.querySelector(".linked-bar")).toBeNull();
  });

  it("shows one chip per kind, with a count for several documents and a badge for checks", () => {
    render([
      group({
        docs: [
          { path: "Lab/North.cablemap.json", name: "North", missing: false },
          { path: "Lab/South.cablemap.json", name: "South", missing: true },
        ],
        checks: [{ key: "unknown", text: "Not in a linked cable map: X-9" }],
      }),
      group({ id: "ip", one: "IP plan", many: "IP plans", chip: "IP plan", docs: [{ path: "Campus.ipplan.json", name: "Campus", missing: false }] }),
    ]);
    expect(host?.querySelectorAll(".linked-chip")).toHaveLength(2);
    expect(chip()?.textContent).toContain("Cable maps · 2");
    expect(chip()?.querySelector(".linked-chip-badge")?.textContent).toContain("2");
    expect(chip()?.getAttribute("aria-label")).toBe("2 cable maps, 2 checks need a look");
    expect(chip("ip")?.textContent).toContain("IP plan: Campus");
    expect(chip("ip")?.querySelector(".linked-chip-badge")).toBeNull();
    expect(chip("ip")?.getAttribute("aria-label")).toBe("IP plan Campus");
  });

  it("opens a panel with Open, Unlink, the checks and their actions, and Add from", () => {
    const unlinked: string[] = [];
    let added = 0;
    render([
      group({
        onUnlink: (path) => unlinked.push(path),
        onAdd: () => (added += 1),
        checks: [{ key: "unknown", text: "Not in a linked cable map: X-9", action: <a href="#open">Open cable map</a> }],
      }),
    ]);
    expect(host?.querySelector(".linked-panel")).toBeNull();
    act(() => chip()?.click());
    const panel = host?.querySelector(".linked-panel");
    expect(panel?.getAttribute("role")).toBe("dialog");
    expect(chip()?.getAttribute("aria-expanded")).toBe("true");
    expect(chip()?.getAttribute("aria-controls")).toBe(panel?.id);
    expect(host?.querySelector('a[aria-label="Open North"]')?.getAttribute("href")).toBe("/cables/Lab/North.cablemap.json");
    expect(document.activeElement).toBe(host?.querySelector('a[aria-label="Open North"]'));
    expect(host?.querySelector('[aria-label="Cable map checks"]')?.textContent).toContain("Open cable map");
    const add = [...(panel?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Add from cable map");
    act(() => add?.click());
    expect(added).toBe(1);
    expect(host?.querySelector(".linked-panel")).toBeNull();
    act(() => chip()?.click());
    act(() => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink North"]')?.click());
    expect(unlinked).toEqual(["Lab/North.cablemap.json"]);
  });

  it("offers removing the kind's tags from its panel, and disables it while read-only", () => {
    let removed = 0;
    render([group({ remove: { label: "Remove cable tags (2)", onRemove: () => (removed += 1) } })]);
    act(() => chip()?.click());
    const item = [...(host?.querySelectorAll<HTMLButtonElement>(".linked-panel button") ?? [])].find((button) => button.textContent === "Remove cable tags (2)");
    act(() => item?.click());
    expect(removed).toBe(1);
    expect(host?.querySelector(".linked-panel")).toBeNull();
    act(() => root?.unmount());
    host?.remove();
    render([group({ remove: { label: "Remove cable tags (2)", onRemove: () => undefined } })], true);
    act(() => chip()?.click());
    const disabled = [...(host?.querySelectorAll<HTMLButtonElement>(".linked-panel button") ?? [])].find((button) => button.textContent === "Remove cable tags (2)");
    expect(disabled?.disabled).toBe(true);
  });

  it("closes the panel on Escape and returns focus to the chip, and on a click outside", () => {
    render([group()]);
    act(() => chip()?.click());
    expect(host?.querySelector(".linked-panel")).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host?.querySelector(".linked-panel")).toBeNull();
    expect(document.activeElement).toBe(chip());
    act(() => chip()?.click());
    act(() => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(host?.querySelector(".linked-panel")).toBeNull();
  });

  it("keeps the labels toggles on the bar, and disables changes while read-only", () => {
    let toggled = 0;
    const labels = { on: true, name: "Cable labels", short: "Cable", title: "Show cable IDs", onToggle: () => (toggled += 1) };
    render([group({ labels, onAdd: () => undefined, onUnlink: () => undefined })]);
    const toggle = host?.querySelector<HTMLButtonElement>('button[aria-label="Cable labels"]');
    expect(toggle?.textContent).toBe("Cable");
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    act(() => toggle?.click());
    expect(toggled).toBe(1);
    act(() => root?.unmount());
    host?.remove();

    render([group({ labels, onAdd: () => undefined, onUnlink: () => undefined })], true);
    expect(host?.querySelector<HTMLButtonElement>('button[aria-label="Cable labels"]')?.disabled).toBe(true);
    act(() => chip()?.click());
    expect(host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink North"]')?.disabled).toBe(true);
    const add = [...(host?.querySelectorAll<HTMLButtonElement>(".linked-panel button") ?? [])].find((item) => item.textContent === "Add from cable map");
    expect(add?.disabled).toBe(true);
    expect(host?.querySelector('a[aria-label="Open North"]')).not.toBeNull();
  });
});

describe("linked data bar add from", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(groups: LinkedGroup[], readOnly = false) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <LinkedDataBar groups={groups} readOnly={readOnly} />
        </MemoryRouter>,
      );
    });
  }

  it("keeps Add from for kinds with nothing linked in one menu", () => {
    const added: string[] = [];
    render([
      group({ id: "ip", docs: [], addLabel: "Add from IP plan", onAdd: () => added.push("ip") }),
      group({ onAdd: () => added.push("cable") }),
      group({ id: "circuit", docs: [], addLabel: "Add from circuit inventory", onAdd: () => added.push("circuit") }),
      group({ id: "none", docs: [], addLabel: "Hidden without a handler" }),
    ]);
    const button = host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button');
    expect(button?.textContent).toBe("Add from▾");
    act(() => button?.click());
    const items = [...(host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].map((item) => item.textContent);
    expect(items).toEqual(["Add from IP plan", "Add from circuit inventory"]);
    expect(document.activeElement?.textContent).toBe("Add from IP plan");
    act(() => host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[1]?.click());
    expect(added).toEqual(["circuit"]);
    expect(host?.querySelector('[role="menu"]')).toBeNull();
  });

  it("shows only Add from when nothing is linked, and disables it while read-only", () => {
    render([group({ docs: [], onAdd: () => undefined })], true);
    expect(host?.querySelector(".linked-chip:not(.linked-add)")).toBeNull();
    expect(host?.textContent).not.toContain("Linked");
    expect(host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.disabled).toBe(true);
  });
});
