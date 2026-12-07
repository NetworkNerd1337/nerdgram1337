/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";
import { CableEditor } from "../src/cable/CableEditor";
import { HierarchyView } from "../src/cable/CableViews";

beforeAll(() => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "g");
  const list = node.transform?.baseVal;
  const proto = list ? Object.getPrototypeOf(list) : null;
  if (proto && typeof proto.consolidate !== "function") proto.consolidate = () => null;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const host = this.closest("[data-sized]");
    if (host?.getAttribute("data-sized") === "0") return new DOMRect(0, 0, 0, 0);
    return new DOMRect(0, 0, 800, 480);
  });
});

function nanTransforms(root: ParentNode): string[] {
  return [...root.querySelectorAll("[transform]")]
    .map((node) => node.getAttribute("transform") ?? "")
    .filter((value) => value.includes("NaN") || value.includes("scale(0)"));
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
}

describe("cable hierarchy presentation", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("draws no picture, and no NaN transform, while the svg has no size", async () => {
    const host = document.createElement("div");
    host.setAttribute("data-sized", "0");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<HierarchyView doc={emptyCableMap("Lab")} themeKey="light" />);
    });
    await settle();
    expect(host.querySelector("circle")).toBeNull();
    expect(nanTransforms(host)).toEqual([]);
  });

  it("fits a sized hierarchy without writing NaN", async () => {
    const host = document.createElement("div");
    host.setAttribute("data-sized", "1");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<HierarchyView doc={emptyCableMap("Lab")} themeKey="light" />);
    });
    await settle();
    expect(host.querySelector("circle")).toBeTruthy();
    expect(nanTransforms(host)).toEqual([]);
    expect(host.textContent).toContain("Lab");
  });

  it("presents one hierarchy and does not write a NaN transform", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableEditor filePath="" draft={emptyCableMap("Lab")} onSaved={() => undefined} />
        </MemoryRouter>,
      );
    });
    const hierarchy = [...host.querySelectorAll("button")].find((button) => button.textContent === "Hierarchy");
    expect(hierarchy).toBeTruthy();
    await act(async () => {
      hierarchy?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(host.querySelectorAll(".cable-hierarchy")).toHaveLength(1);
    const present = [...host.querySelectorAll("button")].find((button) => button.textContent === "Present");
    await act(async () => {
      present?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(host.querySelectorAll(".cable-hierarchy")).toHaveLength(1);
    expect(host.querySelector("#presentation-root .cable-hierarchy")).toBeTruthy();
    expect(host.querySelectorAll(".cable-stage")).toHaveLength(1);
    expect(nanTransforms(host)).toEqual([]);
    const exit = [...host.querySelectorAll("button")].find((button) => button.textContent === "Exit presentation");
    await act(async () => {
      exit?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(host.querySelector("#presentation-root")).toBeNull();
    expect(host.querySelectorAll(".cable-hierarchy")).toHaveLength(1);
    expect(nanTransforms(host)).toEqual([]);
  });
});
