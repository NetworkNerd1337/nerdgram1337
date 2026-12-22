/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addClosure, addFiberCable, addSplice } from "../../server/src/cableMap/fiber.ts";
import { blankRun, emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { addCircuit } from "../../server/src/circuits/grid.ts";
import { emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import { addRow as addPlanRow } from "../../server/src/ipplans/grid.ts";
import { emptyIpPlan, type IpPlanTable } from "../../server/src/ipplans/model.ts";
import { addRow as addRackRow, updateRow as updateRackRow } from "../../server/src/racks/grid.ts";
import { emptyRackElevation, type RackElevationDocument, type RackTable } from "../../server/src/racks/model.ts";
import { addStep } from "../../server/src/runbooks/grid.ts";
import { emptyRunbook } from "../../server/src/runbooks/model.ts";
import { CableGrid } from "../src/cable/CableGrid";
import { FiberSplicesView } from "../src/cable/FiberSplicesView";
import { FiberStrandsView } from "../src/cable/FiberStrandsView";
import { CircuitGrid } from "../src/circuits/CircuitGrid";
import { IpPlanTableGrid } from "../src/ipplans/IpPlanTableGrid";
import { closeLibraryMenu } from "../src/lib/libraryMenu";
import { RackTableGrid } from "../src/racks/RackTableGrid";
import { StepGrid } from "../src/runbooks/StepGrid";
import { menuItem, menuLabels, openMore, rightClick } from "./libraryMenuHelp";

const EDITS = ["Duplicate", "Delete"];
const MOVES = ["Duplicate", "Move up", "Move down", "Delete"];

/** Holds a document the way an editor does, and exposes the latest one. */
function held<T>(start: T, view: (doc: T, onChange: (next: T) => void) => ReactNode) {
  const box = { doc: start };
  function Held() {
    const [doc, setDoc] = useState(start);
    return view(doc, (next) => {
      box.doc = next;
      setDoc(next);
    });
  }
  return { box, node: <Held /> };
}

function runs(...labels: string[]): CableMapDocument {
  const doc = emptyCableMap("Lab");
  doc.runs = labels.map((label, index) => ({ ...blankRun(`r${index + 1}`), label, media: index === 0 ? "OM4" : "" }));
  return doc;
}

function fiberMap(): CableMapDocument {
  let doc = addFiberCable(emptyCableMap("Fiber"), { label: "FDR-1", media: "OS2", strands: 12, zEnd: "SC-1" }).doc;
  doc = addFiberCable(doc, { label: "DST-1", media: "OS2", strands: 12, aEnd: "SC-1" }).doc;
  const closure = addClosure(doc, { label: "SC-1" });
  return addSplice(addSplice(closure.doc, closure.id).doc, closure.id).doc;
}

function rackDoc(): RackElevationDocument {
  let doc = emptyRackElevation("Hall");
  for (const table of ["racks", "devices", "ports", "pdus"] as const) doc = addRackRow(addRackRow(doc, table), table);
  doc = updateRackRow(doc, "devices", doc.devices[0]!.id, "name", "core-sw1");
  doc = updateRackRow(doc, "devices", doc.devices[0]!.id, "role", "Switch");
  return doc;
}

describe("table row menus", () => {
  let root: Root | null = null;
  let where = "";

  function Where() {
    const { pathname, search } = useLocation();
    where = pathname + search;
    return null;
  }

  function render(node: ReactNode): HTMLElement {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root?.render(
        <MemoryRouter>
          <Where />
          {node}
        </MemoryRouter>,
      ),
    );
    return host;
  }

  const row = (host: HTMLElement, index = 0) => host.querySelectorAll<HTMLElement>("tbody tr:not(.cable-group)")[index]!;
  const cell = (host: HTMLElement, id: string) => host.querySelector<HTMLInputElement>(`[data-cable-cell="${id}"]`)!;
  const choose = (label: string) => act(() => menuItem(label)!.click());
  const press = (target: Element, type: "pointerdown" | "mousedown", init: MouseEventInit & { pointerType?: string } = {}) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 2, ...init });
    if (init.pointerType) Object.defineProperty(event, "pointerType", { value: init.pointerType });
    act(() => void target.dispatchEvent(event));
    return event;
  };

  afterEach(() => {
    act(() => closeLibraryMenu());
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it.each<[string, () => ReactNode, string[]]>([
    ["cable schedule", () => held(runs("A-1", "A-2"), (doc, set) => <CableGrid doc={doc} onChange={set} />).node, EDITS],
    ["circuits", () => held(addCircuit(addCircuit(emptyCircuitInventory())), (doc, set) => <CircuitGrid doc={doc} onChange={set} />).node, EDITS],
    ["runbook steps", () => held(addStep(addStep(emptyRunbook())), (doc, set) => <StepGrid doc={doc} onChange={set} />).node, MOVES],
    ...(["racks", "devices", "ports", "pdus"] as RackTable[]).map(
      (table): [string, () => ReactNode, string[]] => [`rack ${table}`, () => held(rackDoc(), (doc, set) => <RackTableGrid doc={doc} table={table} onChange={set} />).node, MOVES],
    ),
    ...(["subnets", "vlans", "hosts"] as IpPlanTable[]).map((table): [string, () => ReactNode, string[]] => [
      `plan ${table}`,
      () => held(addPlanRow(addPlanRow(emptyIpPlan(), table), table), (doc, set) => <IpPlanTableGrid doc={doc} table={table} onChange={set} />).node,
      table === "subnets" ? ["Duplicate", "Move up", "Move down", "Next free subnet", "Delete"] : MOVES,
    ]),
    ["strands", () => held(fiberMap(), (doc, set) => <FiberStrandsView doc={doc} readOnly={false} onChange={set} cableId="" onCable={() => undefined} />).node, ["Trace"]],
    ["splices", () => held(fiberMap(), (doc, set) => <FiberSplicesView doc={doc} readOnly={false} onChange={set} closureId="" onClosure={() => undefined} />).node, ["Trace", "Delete"]],
  ])("gives every row in %s the same menu from right-click and ⋮", (_name, view, expected) => {
    const host = render(view());
    expect(host.querySelectorAll("tbody .library-more")).toHaveLength(host.querySelectorAll("tbody tr").length);
    const event = rightClick(row(host).querySelector("td"));
    expect(event.defaultPrevented).toBe(true);
    expect(menuLabels()).toEqual(expected);
    act(() => closeLibraryMenu());
    openMore(row(host));
    expect(menuLabels()).toEqual(expected);
  });

  it("keeps the browser's menu in the cell being typed in, and opens the row's menu on another cell", () => {
    const { node } = held(runs("A-1", "A-2"), (doc, set) => <CableGrid doc={doc} onChange={set} />);
    const host = render(node);
    const active = cell(host, "r1:media");
    act(() => active.focus());
    press(active, "pointerdown");
    expect(press(active, "mousedown").defaultPrevented).toBe(false);
    expect(rightClick(active).defaultPrevented).toBe(false);
    expect(menuLabels()).toEqual([]);

    const other = cell(host, "r2:media");
    press(other, "pointerdown");
    // The press does not move the cursor into the cell.
    expect(press(other, "mousedown").defaultPrevented).toBe(true);
    expect(rightClick(other).defaultPrevented).toBe(true);
    expect(menuLabels()).toEqual(["Duplicate", "Fill down Media", "Delete"]);
  });

  it("tells a cell the right button just focused from one that already had the cursor", () => {
    const host = render(held(runs("A-1"), (doc, set) => <CableGrid doc={doc} onChange={set} />).node);
    const target = cell(host, "r1:media");
    press(target, "pointerdown");
    act(() => target.focus());
    expect(rightClick(target).defaultPrevented).toBe(true);
    act(() => closeLibraryMenu());

    // The Menu key in a cell is the browser's, whatever was pressed before it.
    act(() => target.focus());
    press(target, "pointerdown");
    act(() => void target.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true })));
    expect(rightClick(target, { button: 0 }).defaultPrevented).toBe(false);
  });

  it("keeps the browser's menu for a long press in a cell, for Shift, and for a link", () => {
    const doc = runs("A-1");
    doc.runs[0]!.circuit = "CKT-1";
    const circuits = { inventories: 1, list: ["CKT-1"], ids: new Map([["ckt-1", { id: "CKT-1", path: "Lab/WAN.circuits.json" }]]) };
    const host = render(held(doc, (next, set) => <CableGrid doc={next} onChange={set} circuits={circuits as never} />).node);
    const target = cell(host, "r1:media");
    press(target, "pointerdown", { button: 0, pointerType: "touch" });
    expect(rightClick(target, { button: 0 }).defaultPrevented).toBe(false);
    expect(rightClick(row(host).querySelector("td"), { shiftKey: true }).defaultPrevented).toBe(false);
    expect(rightClick(row(host).querySelector("a[href]")).defaultPrevented).toBe(false);
    rightClick(row(host).querySelector("td"));
    choose("Open in circuit inventory");
    expect(where).toContain("WAN.circuits.json");
  });

  it("acts on every ticked row from one of them, and on one row from any other", () => {
    const { node, box } = held(runs("A-1", "A-2", "A-3"), (doc, set) => <CableGrid doc={doc} onChange={set} />);
    const host = render(node);
    for (const index of [0, 1]) act(() => row(host, index).querySelector<HTMLInputElement>("input[type='checkbox']")!.click());
    rightClick(row(host, 2).querySelector("td"));
    expect(document.querySelector(".library-menu-title")?.textContent).toBe("A-3");
    expect(menuLabels()).toEqual(EDITS);
    choose("Duplicate");
    expect(box.doc.runs.map((run) => run.label)).toEqual(["A-1", "A-2", "A-3", "A-3"]);

    rightClick(row(host, 1).querySelector("td"));
    expect(document.querySelector(".library-menu-title")?.textContent).toBe("2 cable runs");
    expect(menuLabels()).toEqual(["Duplicate 2 rows", "Bulk edit 2 rows", "Delete 2 rows"]);
    choose("Delete 2 rows");
    expect(box.doc.runs.map((run) => run.label)).toEqual(["A-3", "A-3"]);
  });

  it("fills down from the cell that was right-clicked", () => {
    const { node, box } = held(runs("A-1", "A-2", "A-3"), (doc, set) => <CableGrid doc={doc} onChange={set} />);
    const host = render(node);
    rightClick(cell(host, "r1:media"));
    choose("Fill down Media");
    expect(box.doc.runs.map((run) => run.media)).toEqual(["OM4", "OM4", "OM4"]);
  });

  it("keeps text typed in another cell when the menu closes that cell", () => {
    const { node, box } = held(runs("A-1", "A-2"), (doc, set) => <CableGrid doc={doc} onChange={set} />);
    const host = render(node);
    const typing = cell(host, "r1:label");
    act(() => typing.focus());
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(typing, "A-99");
      typing.dispatchEvent(new Event("input", { bubbles: true }));
    });
    rightClick(row(host, 1).querySelector("td"));
    act(() => typing.blur());
    choose("Delete");
    expect(box.doc.runs.map((run) => run.label)).toEqual(["A-99"]);
  });

  it("offers only what changes nothing when read-only, and nothing in Present", () => {
    const onImpact = vi.fn();
    const doc = rackDoc();
    let host = render(<RackTableGrid doc={doc} table="devices" readOnly onChange={() => undefined} onImpact={onImpact} onAddPorts={() => undefined} />);
    rightClick(row(host).querySelector("td"));
    expect(menuLabels()).toEqual(["Impact"]);
    choose("Impact");
    expect(onImpact).toHaveBeenCalledWith("device", doc.devices[0]!.id);
    // A device with no name has nothing to offer, so the browser's menu stays.
    expect(row(host, 1).querySelector(".library-more")).toBeNull();
    expect(rightClick(row(host, 1).querySelector("td")).defaultPrevented).toBe(false);
    act(() => root?.unmount());
    host = render(<RackTableGrid doc={doc} table="devices" presenting readOnly onChange={() => undefined} onImpact={onImpact} />);
    expect(host.querySelector(".library-more")).toBeNull();
    expect(rightClick(row(host).querySelector("td")).defaultPrevented).toBe(false);
  });

  it("leaves out Move up and Move down while a filter is on", () => {
    const { node } = held(addStep(addStep(emptyRunbook())), (doc, set) => <StepGrid doc={doc} onChange={set} />);
    const host = render(node);
    const group = host.querySelector<HTMLSelectElement>("select[aria-label='Group steps']")!;
    act(() => {
      group.value = "phase";
      group.dispatchEvent(new Event("change", { bubbles: true }));
    });
    rightClick(row(host).querySelector("td"));
    expect(menuLabels()).toEqual(EDITS);
  });

  it("traces a strand and closes the trace from the menu", () => {
    const { node } = held(fiberMap(), (doc, set) => <FiberStrandsView doc={doc} readOnly onChange={set} cableId="" onCable={() => undefined} />);
    const host = render(node);
    openMore(row(host, 2));
    choose("Trace");
    expect(host.querySelector(".fiber-trace")?.textContent).toContain("strand 3");
    openMore(row(host, 2));
    choose("Close trace");
    expect(host.querySelector(".fiber-trace")).toBeNull();
  });

  it("keeps the menus reachable by mouse on a read-only document, and nothing inside a cell", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/index.css"), "utf8");
    const style = document.createElement("style");
    // Only these rules: the whole stylesheet is slow to match here.
    style.textContent = [...css.matchAll(/(?:^\.cable-stage\.is-readonly[^{}]*)\{[^}]*\}/gm)].map((rule) => rule[0]).join("\n");
    document.head.appendChild(style);
    const doc = rackDoc();
    const host = render(
      <div className="cable-stage is-readonly">
        <RackTableGrid doc={doc} table="devices" readOnly onChange={() => undefined} onImpact={() => undefined} />
        <div className="rack-elevation" />
        <div className="cable-ports" />
      </div>,
    );
    const pointer = (selector: string) => getComputedStyle(host.querySelector(selector)!).pointerEvents;
    for (const on of ["tbody td", ".library-more", ".rack-elevation", ".cable-ports"]) expect(pointer(on), on).toBe("auto");
    for (const off of [".cable-stage", ".row-tools", "tbody td > input"]) expect(pointer(off), off).toBe("none");
    style.remove();
  });
});
