/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { CableStart } from "../src/cable/CableStart";
import { DASHBOARD_REFRESH_KEY } from "../src/lib/dashboardRefresh";
import { cableSectionStorageKey } from "../src/lib/cableLibrary";
import type { CableMapIndex } from "../src/hooks/useWorkspace";

function map(path: string, tags: string[] = []): CableMapIndex {
  const name = path.replace(/\.cablemap\.json$/, "");
  return { path, name, mtimeMs: 1, runs: 0, labels: [], tags };
}

const maps = [
  map("alpha.cablemap.json", ["fiber", "copper"]),
  map("beta.cablemap.json", ["fiber"]),
  map("gamma.cablemap.json"),
];

describe("cable map start screen", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    localStorage.clear();
  });

  function render(props: Partial<Parameters<typeof CableStart>[0]> = {}) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <CableStart
            maps={props.maps ?? maps}
            query={props.query ?? ""}
            namesOnly={props.namesOnly}
            onQuery={props.onQuery ?? (() => undefined)}
            onDraft={props.onDraft ?? (() => undefined)}
            tree={props.tree ?? []}
            onChanged={props.onChanged ?? (() => undefined)}
            loading={props.loading}
            error={props.error}
          />
        </MemoryRouter>,
      );
    });
    return host;
  }

  function titles() {
    return [...document.querySelectorAll(".section-toggle")].map((button) => button.textContent?.replace(/\s+/g, " ").trim());
  }

  it("shares the dashboard auto-refresh setting", () => {
    localStorage.setItem(DASHBOARD_REFRESH_KEY, "30s");
    render();
    const selected = document.querySelector<HTMLInputElement>('input[name="dashboard-auto-refresh"][value="30s"]');
    expect(selected?.checked).toBe(true);
    const offLabel = [...document.querySelectorAll(".auto-refresh-options label")].find((label) => label.textContent?.trim() === "Off");
    act(() => {
      offLabel?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(localStorage.getItem(DASHBOARD_REFRESH_KEY)).toBe("off");
    expect(document.querySelector(".toolbar-end .auto-refresh")).toBeTruthy();
    expect(document.querySelector(".toolbar-end .view-toggle")).toBeTruthy();
  });

  it("filters by tag, lists a map in each tag, and keeps Untagged last", () => {
    const host = render();
    expect(titles()).toEqual(["copper (1)", "fiber (2)", "Untagged (1)"]);
    expect(host.textContent).toContain("alpha");
    const fiber = [...document.querySelectorAll(".tag-filter button")].find((button) => button.textContent?.startsWith("fiber"));
    expect(fiber?.getAttribute("aria-pressed")).toBe("false");
    expect(fiber?.querySelector(".tag-filter-count")?.textContent).toContain("2");
    act(() => {
      fiber?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(fiber?.getAttribute("aria-pressed")).toBe("true");
    expect(titles()).toEqual(["fiber (2)"]);
    const cards = [...document.querySelectorAll("#cable-section-0 h3, #cable-section-0 .list-name-line")].map((node) => node.textContent);
    expect(host.textContent).toContain("alpha");
    expect(host.textContent).toContain("beta");
    expect(document.querySelector("#cable-section-untagged")).toBeNull();
    expect(cards.length).toBeGreaterThan(0);
    const all = [...document.querySelectorAll(".tag-filter button")].find((button) => button.textContent === "All tags");
    act(() => {
      all?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(titles()?.at(-1)).toBe("Untagged (1)");
  });

  it("expands and collapses every section and remembers that choice", () => {
    render();
    const collapse = [...document.querySelectorAll(".tree-fold-button")].find((button) => button.textContent === "Collapse all");
    const expand = [...document.querySelectorAll(".tree-fold-button")].find((button) => button.textContent === "Expand all");
    act(() => {
      collapse?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.querySelectorAll(".section-toggle[aria-expanded='false']")).toHaveLength(3);
    expect(document.getElementById("cable-section-0")).toBeNull();
    const copperKey = cableSectionStorageKey({ title: "copper", untagged: false });
    expect(localStorage.getItem(copperKey)).toBe("0");
    expect(localStorage.getItem("nerdgram.cableStart.untagged")).toBe("0");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    render();
    expect(document.querySelectorAll(".section-toggle[aria-expanded='false']")).toHaveLength(3);
    const expandAgain = [...document.querySelectorAll(".tree-fold-button")].find((button) => button.textContent === "Expand all");
    act(() => {
      expandAgain?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.querySelectorAll(".section-toggle[aria-expanded='true']")).toHaveLength(3);
    expect(localStorage.getItem(copperKey)).toBe("1");
    expect(expand).toBeTruthy();
  });

  it("limits search to the file name and path when names only is on", () => {
    const tagged = [map("core-sw-01.example.com patching.cablemap.json", ["audit"])];
    tagged[0] = { ...tagged[0], labels: ["B1-001"] };
    const named = render({ maps: tagged, query: "audit", namesOnly: false });
    expect(named.textContent).toContain("core-sw-01.example.com patching");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const names = render({ maps: tagged, query: "audit", namesOnly: true });
    expect(names.textContent).not.toContain("core-sw-01.example.com patching");
    expect(names.textContent).toContain("No cable maps match that search.");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const byName = render({ maps: tagged, query: "core-sw-01", namesOnly: true });
    expect(byName.textContent).toContain("core-sw-01.example.com patching");
  });

  it("hides empty sections while searching and says when nothing matches", () => {
    const host = render({ query: "beta" });
    expect(titles()).toEqual(["fiber (1)"]);
    expect(host.textContent).toContain("beta");
    expect(host.textContent).not.toContain("alpha");
    expect(document.querySelector("#cable-section-untagged")).toBeNull();
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const missed = render({ query: "missing-id" });
    expect(document.querySelector(".section-toggle")).toBeNull();
    expect(missed.querySelector(".empty-state")?.textContent).toContain("No cable maps match that search.");
    const buttons = [...missed.querySelectorAll(".tree-fold-button")];
    expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(true);
  });

  it("shows a loading message instead of the empty library", () => {
    const host = render({ maps: [], loading: true });
    expect(host.textContent).toContain("Loading cable maps…");
    expect(host.textContent).not.toContain("No cable maps here yet");
    expect(host.querySelector(".tag-filter-empty")).toBeNull();
    expect(host.querySelector(".section-toggle")).toBeNull();
    expect(host.querySelector(".cable-field input")).toBeTruthy();
  });

  it("shows a dismissible load error and still has an empty state after a successful empty load", () => {
    const failed = render({ maps: [], error: "Could not load the workspace." });
    expect(failed.textContent).toContain("Could not load the workspace.");
    expect(failed.textContent).not.toContain("No cable maps here yet");
    const dismiss = failed.querySelector<HTMLButtonElement>('button[aria-label="Dismiss message"]');
    act(() => {
      dismiss?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(failed.textContent).not.toContain("Could not load the workspace.");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const empty = render({ maps: [], loading: false, error: null });
    expect(empty.querySelector(".empty-state")?.textContent).toContain("No cable maps here yet");
    expect(empty.querySelector(".empty-state")?.textContent).toContain("Generate one from data");
  });

  it("uses the diagram rename dialog and omits the drag sentence from Move", () => {
    render();
    const rename = [...document.querySelectorAll("button")].find((button) => button.textContent === "Rename");
    act(() => {
      rename?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const dialog = document.querySelector("[role='dialog']");
    const title = dialog?.querySelector("[id]");
    expect(title?.textContent).toBe("Rename");
    expect(dialog?.querySelector("label")?.textContent).toBe("File name");
    const buttons = [...(dialog?.querySelectorAll(".modal-actions button") ?? [])].map((button) => button.textContent);
    expect(buttons).toEqual(["Cancel", "Rename"]);
    const input = dialog?.querySelector("input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setter?.call(input, "Echo.mmd");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const confirm = [...(dialog?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Rename");
    act(() => {
      confirm?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("Cable maps are not .mmd files.");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector("[role='dialog']")).toBeNull();

    const move = [...document.querySelectorAll("button")].find((button) => button.textContent === "Move to folder");
    act(() => {
      move?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.querySelector("#move-dialog-help")?.textContent).not.toContain("drag this item");
    expect(document.querySelector("#move-dialog-help")?.textContent).toContain("Trash is not a destination.");
  });

  it("keeps the templates link and disables folding when there are no maps", () => {
    const host = render({ maps: [] });
    expect(host.querySelector(".empty-state a")?.textContent).toBe("templates");
    expect(host.querySelector(".tag-filter-empty")?.textContent).toBe("No tags in this folder");
    expect(host.querySelector(".empty-state")?.textContent).toContain("Generate one from data");
    expect(host.querySelector(".empty-state")?.textContent).toContain("start a cable schedule");
    expect(host.querySelector(".section-toggle")).toBeNull();
    expect([...host.querySelectorAll(".tree-fold-button")].every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(host.querySelector(".tree-fold-control")?.nextElementSibling?.classList.contains("empty-state")).toBe(true);
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    const gap = css.match(/\.tree-fold-control \+ \.empty-state \{[^}]+\}/)?.[0] ?? "";
    expect(gap).toContain("margin-top: calc(var(--dialog-gap) * 2)");
  });
});
