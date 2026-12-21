/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { LinkedDataButton, type LinkedGroup, type LinkedMaintenance } from "../src/components/LinkedDataBar";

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

describe("linked data button", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(groups: LinkedGroup[], readOnly = false, maintenance?: LinkedMaintenance) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <LinkedDataButton groups={groups} readOnly={readOnly} maintenance={maintenance} />
        </MemoryRouter>,
      );
    });
    return host;
  }

  const button = () => host?.querySelector<HTMLButtonElement>('[data-testid="linked-data"] > button') ?? null;
  const open = () => act(() => button()?.click());
  const panel = () => host?.querySelector(".linked-data-panel") ?? null;
  const panelButton = (text: string) => [...(panel()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((item) => item.textContent === text);

  it("renders nothing with nothing linked, nothing to add, and no maintenance", () => {
    render([group({ docs: [] }), group({ id: "circuit", docs: [] })]);
    expect(host?.querySelector(".linked-data")).toBeNull();
  });

  it("counts every linked document, with a check mark when every check passes", () => {
    render([
      group({ docs: [{ path: "Lab/North.cablemap.json", name: "North", missing: false }, { path: "Lab/South.cablemap.json", name: "South", missing: false }] }),
      group({ id: "ip", one: "IP plan", many: "IP plans", chip: "IP plan", docs: [{ path: "Campus.ipplan.json", name: "Campus", missing: false }] }),
    ]);
    expect(button()?.textContent).toBe("3 linked✓▾");
    expect(button()?.getAttribute("aria-label")).toBe("3 linked documents, every check passes");
    expect(button()?.querySelector(".linked-chip-badge")).toBeNull();
  });

  it("shows a warning count instead when a check fails or a file is missing", () => {
    render([
      group({
        docs: [
          { path: "Lab/North.cablemap.json", name: "North", missing: false },
          { path: "Lab/South.cablemap.json", name: "South", missing: true },
        ],
        checks: [{ key: "unknown", text: "Not in a linked cable map: X-9" }],
      }),
    ]);
    expect(button()?.querySelector(".linked-chip-badge")?.textContent).toContain("2");
    expect(button()?.querySelector(".linked-chip-ok")).toBeNull();
    expect(button()?.getAttribute("aria-label")).toBe("2 linked documents, 2 checks need a look");
  });

  it("opens one section per linked kind with Open, Unlink, labels, checks, and a summary", () => {
    const unlinked: string[] = [];
    let toggled = 0;
    render([
      group({
        onUnlink: (path) => unlinked.push(path),
        labels: { on: true, name: "Cable labels", short: "Cable", title: "Show cable IDs", onToggle: () => (toggled += 1) },
        checks: [{ key: "unknown", text: "Not in a linked cable map: X-9", action: <a href="#open">Open cable map</a> }],
        summary: "1 cable tagged.",
      }),
      group({ id: "circuit", docs: [], addLabel: "Add from circuit inventory", onAdd: () => undefined }),
    ]);
    expect(panel()).toBeNull();
    open();
    expect(panel()?.getAttribute("role")).toBe("dialog");
    expect(button()?.getAttribute("aria-expanded")).toBe("true");
    expect(button()?.getAttribute("aria-controls")).toBe(panel()?.id);
    expect(host?.querySelector('[data-testid="cable-link-section"]')).not.toBeNull();
    expect(host?.querySelector('[data-testid="circuit-link-section"]')).toBeNull();
    expect(host?.querySelector('a[aria-label="Open North"]')?.getAttribute("href")).toBe("/cables/Lab/North.cablemap.json");
    expect(host?.querySelector('[aria-label="Cable map checks"]')?.textContent).toContain("Open cable map");
    expect(panel()?.textContent).toContain("1 cable tagged.");
    const toggle = host?.querySelector<HTMLButtonElement>('button[aria-label="Cable labels"]');
    expect(toggle?.textContent).toBe("Cable labels");
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    act(() => toggle?.click());
    expect(toggled).toBe(1);
    act(() => host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink North"]')?.click());
    expect(unlinked).toEqual(["Lab/North.cablemap.json"]);
    expect(panel()).toBeNull();
  });

  it("offers every Add from in the Link a document menu", () => {
    const added: string[] = [];
    render([
      group({ id: "ip", docs: [], addLabel: "Add from IP plan", onAdd: () => added.push("ip") }),
      group({ onAdd: () => added.push("cable") }),
      group({ id: "circuit", docs: [], addLabel: "Add from circuit inventory", onAdd: () => added.push("circuit") }),
      group({ id: "none", docs: [], addLabel: "Hidden without a handler" }),
    ]);
    open();
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.click());
    const items = [...(host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].map((item) => item.textContent);
    expect(items).toEqual(["Add from IP plan", "Add from cable map", "Add from circuit inventory"]);
    act(() => host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[2]?.click());
    expect(added).toEqual(["circuit"]);
    expect(panel()).toBeNull();
  });

  it("reads Link data with nothing linked yet", () => {
    render([group({ docs: [], onAdd: () => undefined })]);
    expect(button()?.textContent).toBe("Link data▾");
    expect(button()?.getAttribute("aria-label")).toBe("Link data");
    open();
    expect(panel()?.textContent).toContain("Link data to this diagram");
  });

  it("ends the panel with a How linked data works guide link that opens in a new tab", () => {
    render([group()], true);
    open();
    const links = [...(panel()?.querySelectorAll<HTMLAnchorElement>(".linked-panel-foot a") ?? [])];
    expect(links.map((link) => link.textContent)).toEqual(["How linked data works"]);
    expect(links[0]?.getAttribute("href")).toBe("/docs/docs/features.md#how-linked-data-fits-together");
    expect(links[0]?.getAttribute("target")).toBe("_blank");
    expect(panel()?.lastElementChild?.className).toBe("linked-panel-foot");
  });

  it("keeps Remove tags and Write labels into file in the Maintenance row", () => {
    let removed = 0;
    let written = 0;
    render([group()], false, {
      removeItems: [{ key: "cable", label: "Cable tags (2)", onSelect: () => (removed += 1) }],
      onWriteLabels: () => (written += 1),
    });
    open();
    expect(host?.querySelector('[aria-label="Maintenance"]')).not.toBeNull();
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.click());
    act(() => host?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.click());
    expect(removed).toBe(1);
    expect(panel()).toBeNull();
    open();
    act(() => panelButton("Write labels into file")?.click());
    expect(written).toBe(1);
    expect(panel()).toBeNull();
  });

  it("waits for linked documents before Write labels, and hides it without a handler", () => {
    render([group()], false, { removeItems: [], onWriteLabels: () => undefined, writeLabelsReady: false });
    open();
    expect(panelButton("Write labels into file")?.disabled).toBe(true);
    act(() => root?.unmount());
    host?.remove();
    render([group()], false, { removeItems: [] });
    open();
    expect(host?.querySelector('[aria-label="Maintenance"]')).toBeNull();
  });

  it("disables every change while read-only, and keeps Open", () => {
    const labels = { on: true, name: "Cable labels", short: "Cable", title: "Show cable IDs", onToggle: () => undefined };
    render([group({ labels, onAdd: () => undefined, onUnlink: () => undefined })], true, {
      removeItems: [{ key: "cable", label: "Cable tags (1)", onSelect: () => undefined }],
      onWriteLabels: () => undefined,
    });
    open();
    expect(host?.querySelector<HTMLButtonElement>('button[aria-label="Cable labels"]')?.disabled).toBe(true);
    expect(host?.querySelector<HTMLButtonElement>('button[aria-label="Unlink North"]')?.disabled).toBe(true);
    expect(host?.querySelector<HTMLButtonElement>('[data-testid="linked-add-from"] button')?.disabled).toBe(true);
    expect(host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.disabled).toBe(true);
    expect(panelButton("Write labels into file")?.disabled).toBe(true);
    expect(host?.querySelector('a[aria-label="Open North"]')).not.toBeNull();
  });

  it("closes on Escape with focus back on the button, and on a click outside", () => {
    render([group()]);
    open();
    expect(panel()).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());
    open();
    act(() => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(panel()).toBeNull();
  });

  it("opens Remove tags inside the panel, as the menu of its own row, and fits the panel to the window", () => {
    const items = ["L1 tags (5)", "L2 tags (3)", "VLAN tags (2)", "Site tags (4)", "Every tag (19)"].map((label) => ({
      key: label,
      label,
      onSelect: () => undefined,
    }));
    render([group({ docs: [] })], false, { removeItems: items });
    open();
    const room = Number.parseFloat(panel()?.getAttribute("style")?.match(/--linked-panel-room:\s*([\d.]+)px/)?.[1] ?? "NaN");
    expect(room).toBeGreaterThanOrEqual(160);
    expect(room).toBeLessThanOrEqual(window.innerHeight);
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="layer-remove-tags"] button')?.click());
    const menu = panel()?.querySelector('[role="menu"]');
    expect(menu?.closest(".linked-maintenance")).not.toBeNull();
    expect([...(menu?.querySelectorAll('[role="menuitem"]') ?? [])].map((item) => item.textContent)).toEqual(items.map((item) => item.label));
    expect(document.activeElement?.textContent).toBe("L1 tags (5)");
  });
});
