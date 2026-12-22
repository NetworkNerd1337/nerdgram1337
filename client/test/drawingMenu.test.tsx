/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addFiberCable } from "../../server/src/cableMap/fiber.ts";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";
import { addCircuit, updateCircuit } from "../../server/src/circuits/grid.ts";
import { emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import type { InspectDocuments } from "../../server/src/diagramInspect.ts";
import { blankRow, emptyIpPlan, type IpPlanSubnet, type IpPlanVlan } from "../../server/src/ipplans/model.ts";
import { templateBranchRack } from "../../server/src/racks/templates.ts";
import { drawnElementAt, drawnItemName, drawsNodeOrLink, linkedDocumentItems } from "../src/lib/drawingMenu";
import { closeLibraryMenu } from "../src/lib/libraryMenu";
import { anchorsFromElement } from "../src/lib/sourceJump";
import { topologyTags } from "../src/lib/topologyLens";
import { DEFAULT_ELEVATION_VIEW } from "../src/racks/download";
import { RackElevationView, type RackDrawingItem } from "../src/racks/RackElevationView";
import { nearestLink } from "../src/topology/scene";
import { menuLabels, rightClick } from "./libraryMenuHelp";

/** Synthetic linked documents. IDs and names are made up. */
function documents(): InspectDocuments {
  const plan = emptyIpPlan("Lab");
  plan.vlans = [{ ...(blankRow("vlans", "v1") as IpPlanVlan), vlanId: "10", name: "Users" }, { ...(blankRow("vlans", "v2") as IpPlanVlan), vlanId: "20", name: "Voice" }];
  plan.subnets = [{ ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "10.0.10.0/24" }];
  const map = addFiberCable(emptyCableMap("Lab"), { label: "FDR-1", media: "OS2", strands: 12 }).doc;
  map.runs = [{ ...blankRun("r1"), label: "B1-07" }];
  let circuits = addCircuit(emptyCircuitInventory());
  circuits = updateCircuit(circuits, circuits.circuits[0]!.id, "circuitId", "CKT-1");
  return {
    ipPlans: [{ path: "Lab/Plan.ipplan.json", document: plan }],
    cableMaps: [{ path: "Lab/Cables.cablemap.json", document: map }],
    circuitInventories: [{ path: "Lab/WAN.circuits.json", document: circuits }],
    rackElevations: [{ path: "Lab/Hall.racks.json", document: templateBranchRack() }],
  };
}

describe("what a drawn node or link offers", () => {
  const open = (tags: string[]) => {
    const hrefs: string[] = [];
    const items = linkedDocumentItems(tags, documents(), (href) => hrefs.push(href));
    return items.map((item) => {
      item.onSelect();
      return [item.label, decodeURIComponent(hrefs.at(-1) ?? "")];
    });
  };

  it("opens Impact and the row in the linked document", () => {
    const device = templateBranchRack().devices.find((item) => item.name === "br01-sw1")!;
    expect(open(["device:br01-sw1"])).toEqual([
      ["Impact", `/impact?kind=device&path=Lab/Hall.racks.json&id=${device.id}`],
      ["Open in rack elevation", expect.stringMatching(new RegExp(`Hall\\.racks\\.json\\?view=devices&row=${device.id}$`))],
    ]);
    expect(open(["circuit:ckt-1"]).map(([label]) => label)).toEqual(["Impact", "Open in circuit inventory"]);
    expect(open(["cable:FDR-1"])[0]![1]).toContain("kind=fiber");
  });

  it("names each one when a tool has several, and has no Impact for a VLAN or subnet", () => {
    expect(open(["cable:B1-07", "cable:FDR-1"]).map(([label]) => label)).toEqual([
      "Impact of B1-07",
      "Impact of FDR-1",
      "Open B1-07 in cable map",
      "Open FDR-1 in cable map",
    ]);
    expect(open(["vlan:10", "vlan:20", "subnet:10.0.10.0/24"])).toEqual([
      ["Open VLAN 10 in IP plan", expect.stringContaining("view=vlans&row=v1")],
      ["Open VLAN 20 in IP plan", expect.stringContaining("view=vlans&row=v2")],
      ["Open 10.0.10.0/24 in IP plan", expect.stringContaining("view=subnets&row=s1")],
    ]);
  });

  it("offers nothing for a value no linked document defines", () => {
    expect(open(["device:missing", "vlan:99", "l2", "site:HQ"])).toEqual([]);
  });

  it("knows a node or link from a slice, an axis, or empty space", () => {
    document.body.innerHTML = `<svg><g data-ast="n:core"><text>Core  switch</text></g><path data-ast="e:core>edge" /><g data-ast="m:Client>API"></g>
      <g data-ast="slice:Video"></g><g data-ast="ax:x"></g><g data-ast="field:0-15"></g><rect /></svg>`;
    const shapes = [...document.querySelectorAll("svg > *")].map((shape) => anchorsFromElement(shape));
    expect(shapes.map(drawsNodeOrLink)).toEqual([true, true, true, false, false, false, false]);
    expect(shapes.slice(0, 3).map(drawnItemName)).toEqual(["Core switch", "core → edge", "Client → API"]);
  });

  it("reaches a thin link from a few pixels away, and nothing further", () => {
    document.body.innerHTML = `<div id="root"><svg><path data-ast="e:core>edge" /><rect /></svg></div>`;
    const root = document.getElementById("root")!;
    const [link, blank] = [root.querySelector("path")!, root.querySelector("rect")!];
    const probe = vi.fn((_x: number, y: number) => (Math.abs(y - 100) < 1 ? link : blank));
    Object.assign(document, { elementFromPoint: probe });
    expect(drawnElementAt(root, link, { x: 10, y: 100 })).toBe(link);
    expect(probe).not.toHaveBeenCalled();
    expect(drawnElementAt(root, blank, { x: 10, y: 104 })).toBe(link);
    expect(drawnElementAt(root, blank, { x: 10, y: 120 })).toBeNull();
    expect(drawnElementAt(root, document.body, { x: 10, y: 100 })).toBeNull();
  });

  it("finds the tags of a topology device and of each parallel link", () => {
    const source = ["flowchart LR", '  a["sw-a"] --> b["sw-b"]', "  a --> b", "  %% nerdgram:tag a device:sw-a", "  %% nerdgram:tag a>b#0 cable:C-1", "  %% nerdgram:tag a>b#1 cable:C-2", ""].join("\n");
    const devices = [{ id: "x", name: "sw-a" }, { id: "y", name: "sw-b" }];
    const links = ["1", "2", "3"].map((id) => ({ id, localDevice: "x", remoteDevice: "y" }));
    expect(topologyTags(source, devices, links, { device: "x" })).toEqual(["device:sw-a"]);
    expect(links.map((link) => topologyTags(source, devices, links, { link: link.id }))).toEqual([["cable:C-1"], ["cable:C-2"], []]);
  });

  it("picks the nearest 3-D link within reach", () => {
    const line = (id: string, y: number) => ({ id, points: [{ x: 0, y }, { x: 50, y }, { x: 100, y }] });
    expect(nearestLink([line("a", 0), line("b", 10)], { x: 70, y: 7 })).toBe("b");
    expect(nearestLink([line("a", 0), line("b", 10)], { x: 70, y: 30 })).toBe("");
    expect(nearestLink([line("a", 0)], { x: 120, y: 0 })).toBe("");
  });
});

describe("rack elevation picture", () => {
  let root: Root | null = null;
  const render = (node: ReactNode) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(node));
    return host;
  };
  afterEach(() => {
    act(() => closeLibraryMenu());
    act(() => root?.unmount());
    document.body.innerHTML = "";
  });

  it("opens a menu on a device or its rack, and not on empty space or in Present", () => {
    const doc = templateBranchRack();
    const menuFor = vi.fn((item: RackDrawingItem) => ({ title: item.id, items: [{ label: `Show ${item.table}`, onSelect: () => undefined }] }));
    const host = render(<RackElevationView doc={doc} view={DEFAULT_ELEVATION_VIEW} onView={() => undefined} menuFor={menuFor} />);
    const device = host.querySelector("[data-device-id]")!;
    expect(rightClick(device.querySelector("rect")).defaultPrevented).toBe(true);
    expect(menuLabels()).toEqual(["Show devices"]);
    expect(menuFor).toHaveBeenLastCalledWith({ table: "devices", id: device.getAttribute("data-device-id") });
    rightClick(host.querySelector("[data-rack-id] > rect"));
    expect(menuLabels()).toEqual(["Show racks"]);
    act(() => closeLibraryMenu());
    expect(rightClick(host.querySelector(".rack-elevation")).defaultPrevented).toBe(false);
    expect(rightClick(device, { shiftKey: true }).defaultPrevented).toBe(false);
    act(() => root?.unmount());
    const shown = render(<RackElevationView doc={doc} view={DEFAULT_ELEVATION_VIEW} onView={() => undefined} presenting />);
    expect(rightClick(shown.querySelector("[data-device-id]")).defaultPrevented).toBe(false);
  });
});
