/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { IpPlanOverview, type IpPlanJump, type IpPlanOverviewMode } from "../src/ipplans/IpPlanOverview";
import { ipPlanPrintSections } from "../src/ipplans/download";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet } from "../../server/src/ipplans/model.ts";

/** A synthetic plan with private and documentation prefixes. */
function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.fields.ipv4Allocation = "10.20.0.0/22";
  const rows: [string, string, string, string][] = [
    ["s1", "10.20.0.0/24", "Users", "Floor 1"],
    ["s2", "10.20.1.0/26", "Voice", "Phones"],
    ["s3", "10.20.1.128/26", "Voice", "Phones 2"],
    ["s4", "10.20.3.0/30", "", "Uplink"],
  ];
  doc.subnets = rows.map(([id, prefix, purpose, name]) => ({ ...(blankRow("subnets", id) as IpPlanSubnet), prefix, purpose, name, vrf: "CORP" }));
  return doc;
}

describe("block usage map", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(props: Parameters<typeof IpPlanOverview>[0]) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(createElement(IpPlanOverview, props)));
    return host;
  }

  it("switches between Tree and Map", () => {
    const modes: IpPlanOverviewMode[] = [];
    const view = render({ doc: plan(), mode: "tree", onModeChange: (mode) => modes.push(mode) });
    expect(view.querySelector(".ipplan-tree")).not.toBeNull();
    expect(view.querySelector(".ipplan-map")).toBeNull();
    const map = [...view.querySelectorAll<HTMLButtonElement>(".view-toggle button")].find((item) => item.textContent === "Map");
    expect(map?.getAttribute("aria-pressed")).toBe("false");
    act(() => map?.click());
    expect(modes).toEqual(["map"]);
  });

  it("draws cells, a legend, the summary, and the free ranges", () => {
    const view = render({ doc: plan(), mode: "map", onModeChange: () => undefined, onJump: () => undefined, onFindFree: () => undefined });
    const grid = view.querySelector(".ipplan-map-grid");
    expect(grid?.getAttribute("aria-label")).toBe("10.20.0.0/22 usage map in VRF CORP, each cell a /30");
    const cells = [...view.querySelectorAll<HTMLButtonElement>(".ipplan-map-grid button")];
    expect(cells).toHaveLength(256);
    expect(cells.filter((cell) => cell.tabIndex === 0)).toHaveLength(1);
    expect(cells[0]?.dataset.tone).toBe("0");
    expect(cells[0]?.getAttribute("aria-label")).toBe("10.20.0.0/30 is in 10.20.0.0/24 · Floor 1 · Users");
    expect(cells[64]?.dataset.tone).toBe("1");
    expect(cells[80]?.getAttribute("aria-label")).toBe("10.20.1.64/30 is free");
    expect(cells[192]?.dataset.tone).toBe("none");
    const legend = [...view.querySelectorAll(".ipplan-map-legend li")].map((item) => item.textContent);
    expect(legend).toEqual(["Users", "Voice", "No purpose", "Free"]);
    expect(view.querySelector(".ipplan-map-summary")?.textContent).toBe("37.8% used · 3 free ranges · largest free 10.20.2.0/24Fragmented");
    const free = [...view.querySelectorAll(".ipplan-map-free li")].map((item) => item.textContent);
    expect(free.slice(0, 3)).toEqual(["10.20.2.0/24", "10.20.3.128/25", "10.20.1.64/26"]);
    expect(free).toHaveLength(9);
  });

  it("moves with arrow keys, names the focused cell, and opens rows or Next free subnet", () => {
    const jumps: IpPlanJump[] = [];
    const finds: [string, string][] = [];
    const view = render({
      doc: plan(),
      mode: "map",
      onModeChange: () => undefined,
      onJump: (target) => jumps.push(target),
      onFindFree: (block, vrf) => finds.push([block, vrf]),
    });
    const grid = view.querySelector<HTMLDivElement>(".ipplan-map-grid")!;
    const cells = () => [...view.querySelectorAll<HTMLButtonElement>(".ipplan-map-grid button")];
    act(() => cells()[0]!.focus());
    act(() => grid.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    expect(document.activeElement).toBe(cells()[16]);
    expect(cells()[16]!.tabIndex).toBe(0);
    expect(cells()[0]!.tabIndex).toBe(-1);
    act(() => grid.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));
    expect(document.activeElement).toBe(cells()[255]);
    expect(view.querySelector(".ipplan-map-caption")?.textContent).toBe("10.20.3.252/30 is free");

    act(() => cells()[64]!.click());
    expect(jumps).toEqual([{ table: "subnets", rowId: "s2", column: "prefix" }]);
    act(() => cells()[255]!.click());
    expect(finds).toEqual([["10.20.0.0/22", "CORP"]]);
  });

  it("draws a read-only map in Present", () => {
    const view = render({ doc: plan(), mode: "map", presenting: true });
    expect(view.querySelectorAll(".ipplan-map-grid button")).toHaveLength(0);
    expect(view.querySelectorAll(".ipplan-map-grid [role='img']")).toHaveLength(256);
    expect(view.querySelector(".view-toggle")).toBeNull();
  });

  it("prints the maps only when Map is chosen", () => {
    expect(ipPlanPrintSections(plan()).some((section) => section.svg)).toBe(false);
    const sections = ipPlanPrintSections(plan(), { usageMap: true }).filter((section) => section.svg);
    expect(sections.map((section) => section.heading)).toEqual(["Block usage: 10.20.0.0/22 in VRF CORP"]);
    expect(sections[0]?.svg).toContain("Fragmented");
  });
});
