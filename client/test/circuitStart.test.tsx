/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { CircuitStart } from "../src/circuits/CircuitStart";
import { circuitSectionStorageKey } from "../src/lib/circuitLibrary";
import type { CircuitInventoryIndex } from "../src/hooks/useWorkspace";

function inventory(path: string, tags: string[] = [], circuitIds: string[] = []): CircuitInventoryIndex {
  const name = path.replace(/\.circuits\.json$/, "");
  return { path, name, mtimeMs: 1, circuits: circuitIds.length, circuitIds, carriers: [], tags };
}

const inventories = [
  inventory("alpha.circuits.json", ["wan", "core"], ["ACME-1"]),
  inventory("beta.circuits.json", ["wan"]),
  inventory("gamma.circuits.json"),
];

describe("circuit inventory start screen", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    localStorage.clear();
  });

  function render(props: Partial<Parameters<typeof CircuitStart>[0]> = {}) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <CircuitStart
            inventories={props.inventories ?? inventories}
            query={props.query ?? ""}
            namesOnly={props.namesOnly}
            onQuery={props.onQuery ?? (() => undefined)}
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

  it("offers new, import, search, view, and auto-refresh like the cable map screen", () => {
    const host = render();
    const links = [...host.querySelectorAll(".cable-choices a")].map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["Start a circuit inventory", "/tools/circuits/new"],
      ["Import CSV", "/tools/circuits/import"],
    ]);
    expect(host.querySelector("input[placeholder='Name, path, circuit ID, carrier, or tag']")).toBeTruthy();
    expect(host.querySelector(".toolbar-end .view-toggle")).toBeTruthy();
    expect(host.querySelector(".toolbar-end .auto-refresh")).toBeTruthy();
  });

  it("groups by tag, filters by tag, and keeps Untagged last", () => {
    render();
    expect(titles()).toEqual(["core (1)", "wan (2)", "Untagged (1)"]);
    const wan = [...document.querySelectorAll(".tag-filter button")].find((button) => button.textContent?.startsWith("wan"));
    act(() => {
      wan?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(wan?.getAttribute("aria-pressed")).toBe("true");
    expect(titles()).toEqual(["wan (2)"]);
    expect(document.querySelector("#circuit-section-untagged")).toBeNull();
  });

  it("collapses every section and remembers it", () => {
    render();
    const collapse = [...document.querySelectorAll(".tree-fold-button")].find((button) => button.textContent === "Collapse all");
    act(() => {
      collapse?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.querySelectorAll(".section-toggle[aria-expanded='false']")).toHaveLength(3);
    expect(localStorage.getItem(circuitSectionStorageKey({ title: "wan", untagged: false }))).toBe("0");
    expect(localStorage.getItem("nerdgram.circuitStart.untagged")).toBe("0");
  });

  it("searches circuit IDs, and names only keeps to the file name", () => {
    const host = render({ query: "acme-1" });
    expect(titles()).toEqual(["core (1)", "wan (1)"]);
    expect(host.textContent).toContain("alpha");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const names = render({ query: "acme-1", namesOnly: true });
    expect(names.querySelector(".empty-state")?.textContent).toContain("No circuit inventories match that search.");
  });

  it("shows loading, then the empty library message", () => {
    const loading = render({ inventories: [], loading: true });
    expect(loading.textContent).toContain("Loading circuit inventories…");
    expect(loading.textContent).not.toContain("No circuit inventories here yet");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    const empty = render({ inventories: [] });
    expect(empty.querySelector(".empty-state")?.textContent).toContain("No circuit inventories here yet");
  });

  it("renames with the circuit inventory rules", () => {
    render();
    const rename = [...document.querySelectorAll("button")].find((button) => button.textContent === "Rename");
    act(() => {
      rename?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const dialog = document.querySelector("[role='dialog']");
    const input = dialog?.querySelector<HTMLInputElement>("#circuit-rename-name");
    expect(input).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setter?.call(input, "Echo.cablemap.json");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const confirm = [...(dialog?.querySelectorAll(".modal-actions button") ?? [])].find((button) => button.textContent === "Rename");
    act(() => {
      confirm?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("Circuit inventories are not cable maps.");
  });
});
