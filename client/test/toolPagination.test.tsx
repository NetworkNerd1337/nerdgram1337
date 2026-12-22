/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { addRun } from "../../server/src/cableMap/grid.ts";
import { addClosure, addFiberCable, addSplice } from "../../server/src/cableMap/fiber.ts";
import { emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { addStep } from "../../server/src/runbooks/grid.ts";
import { emptyRunbook, type RunbookDocument } from "../../server/src/runbooks/model.ts";
import { addRow } from "../../server/src/ipplans/grid.ts";
import { addCircuit } from "../../server/src/circuits/grid.ts";
import { emptyCircuitInventory, type CircuitInventoryDocument } from "../../server/src/circuits/model.ts";
import { addRow as addRackRow } from "../../server/src/racks/grid.ts";
import { emptyRackElevation, type RackElevationDocument } from "../../server/src/racks/model.ts";
import { CircuitGrid } from "../src/circuits/CircuitGrid";
import { RackTableGrid } from "../src/racks/RackTableGrid";
import { emptyIpPlan, type IpPlanDocument } from "../../server/src/ipplans/model.ts";
import { CableGrid } from "../src/cable/CableGrid";
import { CableStart } from "../src/cable/CableStart";
import { FiberSplicesView } from "../src/cable/FiberSplicesView";
import { FiberStrandsView } from "../src/cable/FiberStrandsView";
import { StepGrid } from "../src/runbooks/StepGrid";
import { IpPlanTableGrid } from "../src/ipplans/IpPlanTableGrid";
import {
  CABLE_ROWS_PAGE_KEY,
  CABLE_START_PAGE_KEY,
  FIBER_SPLICES_PAGE_KEY,
  FIBER_STRANDS_PAGE_KEY,
  addedId,
} from "../src/components/SectionPager";
import type { CableMapIndex } from "../src/hooks/useWorkspace";

function cableRuns(count: number): CableMapDocument {
  let doc = emptyCableMap("Pager lab");
  for (let index = 0; index < count; index += 1) doc = addRun(doc);
  return doc;
}

function steps(count: number): RunbookDocument {
  let doc = emptyRunbook("Pager runbook");
  for (let index = 0; index < count; index += 1) doc = addStep(doc);
  return doc;
}

function subnets(count: number): IpPlanDocument {
  let doc = emptyIpPlan("Pager plan");
  for (let index = 0; index < count; index += 1) doc = addRow(doc, "subnets");
  return doc;
}

function CircuitHarness({ start }: { start: CircuitInventoryDocument }) {
  const [doc, setDoc] = useState(start);
  return <CircuitGrid doc={doc} onChange={setDoc} />;
}

function RackHarness({ start }: { start: RackElevationDocument }) {
  const [doc, setDoc] = useState(start);
  return <RackTableGrid doc={doc} table="devices" onChange={setDoc} />;
}

function CableHarness({ start }: { start: CableMapDocument }) {
  const [doc, setDoc] = useState(start);
  return <CableGrid doc={doc} onChange={setDoc} />;
}

function StepHarness({ start }: { start: RunbookDocument }) {
  const [doc, setDoc] = useState(start);
  return <StepGrid doc={doc} onChange={setDoc} />;
}

function FiberHarness({ start, view }: { start: CableMapDocument; view: "strands" | "splices" }) {
  const [doc, setDoc] = useState(start);
  const [id, setId] = useState("");
  return view === "strands" ? (
    <FiberStrandsView doc={doc} readOnly={false} onChange={setDoc} cableId={id} onCable={setId} />
  ) : (
    <FiberSplicesView doc={doc} readOnly={false} onChange={setDoc} closureId={id} onClosure={setId} />
  );
}

function bodyRows(host: ParentNode): HTMLTableRowElement[] {
  return [...host.querySelectorAll<HTMLTableRowElement>("tbody tr")].filter((row) => !row.classList.contains("cable-group"));
}

function button(host: ParentNode, label: string): HTMLButtonElement {
  const match = [...host.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.getAttribute("aria-label") === label || item.textContent?.trim() === label,
  );
  if (!match) throw new Error(`No button ${label}`);
  return match;
}

function click(target: HTMLElement) {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function status(host: ParentNode): string {
  return host.querySelector(".history-page-status-full")?.textContent ?? "";
}

describe("tool pagination", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    localStorage.clear();
  });

  function render(node: React.ReactNode) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<MemoryRouter>{node}</MemoryRouter>);
    });
    return host;
  }

  it("hides the page controls while a table fits on one page", () => {
    const host = render(<CableHarness start={cableRuns(3)} />);
    expect(bodyRows(host)).toHaveLength(3);
    expect(host.querySelector(".table-pager")).toBeNull();
  });

  it("pages the cable schedule 50 rows at a time with the shared controls", () => {
    const host = render(<CableHarness start={cableRuns(60)} />);
    const nav = host.querySelector<HTMLElement>("nav.history-pager.table-pager");
    expect(nav?.getAttribute("aria-label")).toBe("Cable run pages");
    expect(nav?.querySelector("select")?.getAttribute("aria-label")).toBe("Cable runs per page");
    expect([...(nav?.querySelectorAll("option") ?? [])].map((option) => option.textContent)).toEqual(["20", "50", "100", "All"]);
    expect(bodyRows(host)).toHaveLength(50);
    expect(status(host)).toBe("Showing 1–50 of 60. Page 1 of 2");
    click(button(host, "Next page"));
    expect(bodyRows(host)).toHaveLength(10);
    expect(status(host)).toBe("Showing 51–60 of 60. Page 2 of 2");
  });

  it("keeps the page size for the next visit", () => {
    const host = render(<CableHarness start={cableRuns(60)} />);
    choose(host.querySelector<HTMLSelectElement>(".table-pager select")!, "all");
    expect(bodyRows(host)).toHaveLength(60);
    expect(localStorage.getItem(CABLE_ROWS_PAGE_KEY)).toBe("all");
  });

  it("opens the last page when Add row puts a row there", () => {
    const host = render(<CableHarness start={cableRuns(50)} />);
    expect(host.querySelector(".table-pager")).toBeNull();
    click(button(host, "Add row"));
    expect(status(host)).toBe("Showing 51–51 of 51. Page 2 of 2");
    expect(bodyRows(host)).toHaveLength(1);
  });

  it("follows the keyboard onto the next page", () => {
    const start = cableRuns(55);
    const host = render(<CableHarness start={start} />);
    const last = start.runs[49];
    const cell = host.querySelector<HTMLInputElement>(`[data-cable-cell="${last.id}:label"]`);
    expect(cell).toBeTruthy();
    act(() => {
      cell!.focus();
      cell!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(status(host)).toBe("Showing 51–55 of 55. Page 2 of 2");
    const next = start.runs[50];
    expect(document.activeElement?.getAttribute("data-cable-cell")).toBe(`${next.id}:label`);
  });

  it("goes back to the first page when the filter changes", () => {
    const host = render(<CableHarness start={cableRuns(60)} />);
    click(button(host, "Last page"));
    expect(status(host)).toContain("Page 2 of 2");
    const filter = host.querySelector<HTMLInputElement>('input[aria-label="Filter cable runs"]')!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(filter, "C");
      filter.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(status(host)).toContain("Page 1 of");
  });

  it("opens the page that holds a moved step", () => {
    const start = steps(51);
    const host = render(<StepHarness start={start} />);
    click(button(host, "Next page"));
    const moved = start.steps[50];
    const cell = host.querySelector<HTMLElement>(`[data-step-cell^="${moved.id}:"]`);
    act(() => {
      cell?.focus();
    });
    click(button(host, "Move up"));
    expect(status(host)).toBe("Showing 1–50 of 51. Page 1 of 2");
    expect(host.querySelector(`[data-step-cell^="${moved.id}:"]`)).toBeTruthy();
  });

  it("opens the page of a row the IP plan editor jumps to", () => {
    const doc = subnets(70);
    const target = doc.subnets[65];
    const host = render(<IpPlanTableGrid doc={doc} table="subnets" onChange={() => undefined} />);
    expect(host.querySelector(`[data-ipplan-cell^="subnets:${target.id}:"]`)).toBeNull();
    act(() => {
      root?.render(<MemoryRouter><IpPlanTableGrid doc={doc} table="subnets" onChange={() => undefined} revealRowId={target.id} /></MemoryRouter>);
    });
    expect(status(host)).toBe("Showing 51–70 of 70. Page 2 of 2");
    expect(document.activeElement?.getAttribute("data-ipplan-cell")?.startsWith(`subnets:${target.id}:`)).toBe(true);
  });

  it("pages circuit inventories and rack tables the same way", () => {
    let circuits = emptyCircuitInventory("WAN");
    for (let index = 0; index < 55; index += 1) circuits = addCircuit(circuits);
    let host = render(<CircuitHarness start={circuits} />);
    expect(bodyRows(host)).toHaveLength(50);
    expect(host.querySelector(".table-pager")?.getAttribute("aria-label")).toBe("Circuit pages");
    click(button(host, "Add row"));
    expect(status(host)).toBe("Showing 51–56 of 56. Page 2 of 2");
    act(() => root?.unmount());

    let racks = emptyRackElevation("Row A");
    for (let index = 0; index < 52; index += 1) racks = addRackRow(racks, "devices");
    host = render(<RackHarness start={racks} />);
    expect(bodyRows(host)).toHaveLength(50);
    expect(host.querySelector(".table-pager select")?.getAttribute("aria-label")).toBe("Devices per page");
    click(button(host, "Next page"));
    expect(bodyRows(host)).toHaveLength(2);
  });

  it("pages fiber strands and still selects every strand", () => {
    let doc = emptyCableMap("Fiber pager");
    doc = addFiberCable(doc, { label: "FDR-1", media: "OS2", strands: 72, strandsPerTube: 12 }).doc;
    const host = render(<FiberHarness start={doc} view="strands" />);
    expect(bodyRows(host)).toHaveLength(50);
    expect(host.querySelector(".table-pager")?.getAttribute("aria-label")).toBe("Strand pages");
    act(() => {
      host.querySelector<HTMLInputElement>('input[aria-label="Select every strand"]')!.click();
    });
    expect(host.textContent).toContain("72 of 72 strands selected");
    click(button(host, "Next page"));
    expect(bodyRows(host)).toHaveLength(22);
    expect(host.querySelector('input[aria-label="Select strand 72"]')).toBeTruthy();
    choose(host.querySelector<HTMLSelectElement>(".table-pager select")!, "100");
    expect(localStorage.getItem(FIBER_STRANDS_PAGE_KEY)).toBe("100");
  });

  it("pages splices, numbers them across pages, and opens the page of a new splice", () => {
    let doc = emptyCableMap("Splice pager");
    doc = addFiberCable(doc, { label: "FDR-1", media: "OS2", strands: 96, strandsPerTube: 12, zEnd: "SC-1" }).doc;
    const closure = addClosure(doc, { label: "SC-1" });
    doc = closure.doc;
    for (let index = 0; index < 50; index += 1) doc = addSplice(doc, closure.id).doc;
    const host = render(<FiberHarness start={doc} view="splices" />);
    expect(bodyRows(host)).toHaveLength(50);
    expect(host.querySelector(".table-pager")).toBeNull();
    click(button(host, "Add splice"));
    expect(status(host)).toBe("Showing 51–51 of 51. Page 2 of 2");
    expect(host.querySelector('input[aria-label="Select splice 51"]')).toBeTruthy();
    choose(host.querySelector<HTMLSelectElement>(".table-pager select")!, "20");
    expect(localStorage.getItem(FIBER_SPLICES_PAGE_KEY)).toBe("20");
  });

  it("pages each start screen section 20 at a time like the dashboard", () => {
    const maps: CableMapIndex[] = Array.from({ length: 25 }, (_, index) => {
      const name = `map-${String(index + 1).padStart(2, "0")}`;
      return { path: `${name}.cablemap.json`, name, mtimeMs: 1, runs: 0, labels: [], tags: [] };
    });
    const host = render(
      <>
        <CableStart maps={maps} query="" onQuery={() => undefined} onDraft={() => undefined} tree={[]} onChanged={() => undefined} />
      </>,
    );
    const nav = host.querySelector<HTMLElement>(".dashboard-section nav.history-pager.dashboard-pager");
    expect(nav?.getAttribute("aria-label")).toBe("Cable map pages");
    expect(host.textContent).toContain("map-20");
    expect(host.textContent).not.toContain("map-21");
    click(button(host, "Next page"));
    expect(host.textContent).toContain("map-25");
    expect(host.textContent).not.toContain("map-01");
    choose(nav!.querySelector("select")!, "50");
    expect(localStorage.getItem(CABLE_START_PAGE_KEY)).toBe("50");
    expect(host.textContent).toContain("map-01");
  });

  it("finds the row a change added", () => {
    expect(addedId([{ id: "a" }], [{ id: "a" }, { id: "b" }])).toBe("b");
    expect(addedId([{ id: "a" }], [{ id: "a" }])).toBeUndefined();
  });
});
