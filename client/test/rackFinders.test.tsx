/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankRow, emptyRackElevation, normalizeRackElevation, type RackElevationDocument } from "../../server/src/racks/model.ts";
import type { PortUsage } from "../../server/src/racks/portLinks.ts";
import { findRackSpace } from "../../server/src/racks/freeSpace.ts";
import { validateRackElevation } from "../../server/src/racks/grid.ts";
import { FindPortDialog } from "../src/racks/FindPortDialog";
import { FindSpaceDialog } from "../src/racks/FindSpaceDialog";
import { addDeviceInGap, reservePorts } from "../src/racks/finderEdits";

const port = (id: string, name: string, status = "Free") => ({ ...blankRow("ports", id), rack: "R1", device: "sw1", name, status, description: "old" });
const doc: RackElevationDocument = normalizeRackElevation({
  ...emptyRackElevation("Hall"),
  racks: [{ ...blankRow("racks", "r1"), name: "R1", heightU: "10", row: "Row A" }],
  devices: [{ ...blankRow("devices", "d1"), rack: "R1", name: "sw1", position: "3", role: "Switch", status: "Active" }],
  ports: [port("p1", "Gi1/0/1"), port("p2", "Gi1/0/2"), port("p3", "Gi1/0/3"), port("p4", "Gi1/0/4", "Reserved")],
})!;
const usage: PortUsage = {
  path: "Hall.racks.json",
  warnings: [],
  ports: doc.ports.map((item) => ({
    portId: item.id,
    rack: item.rack,
    device: item.device,
    name: item.name,
    links: item.id === "p3" ? [{ kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", where: "Cable C-3", far: "" }] : [],
  })),
};

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const submit = () => dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!;
const field = (label: string) =>
  [...dialog().querySelectorAll("label")].find((item) => item.textContent?.trim().startsWith(label))!.querySelector<HTMLInputElement>("input")!;
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("Find a free port", () => {
  it("reserves the checked ports with a description, and opens a port to check", async () => {
    const onReserve = vi.fn();
    const onOpen = vi.fn();
    await act(async () => root.render(<FindPortDialog doc={doc} usage={usage} onReserve={onReserve} onOpen={onOpen} onClose={() => undefined} />));
    const boxes = dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes).toHaveLength(2);
    expect(dialog().textContent).toContain("2 free ports");
    expect(dialog().textContent).toContain("Cable C-3 in Campus");
    expect(dialog().textContent).toContain("1 Reserved");
    expect(submit().disabled).toBe(true);
    await act(async () => boxes[1]!.click());
    await type(field("Description"), "Uplink");
    expect(submit().textContent).toBe("Reserve 1 port");
    await act(async () => submit().click());
    expect(onReserve).toHaveBeenCalledWith(["p2"], "Uplink");
    await act(async () => dialog().querySelector<HTMLButtonElement>('button[aria-label="Open sw1 Gi1/0/3"]')!.click());
    expect(onOpen).toHaveBeenCalledWith("p3");
  });

  it("offers nothing until the cables are read, and only looks when read-only", async () => {
    const render = (known: PortUsage | null, readOnly: boolean) =>
      act(async () => root.render(<FindPortDialog doc={doc} usage={known} readOnly={readOnly} onReserve={() => undefined} onOpen={() => undefined} onClose={() => undefined} />));
    await render(null, false);
    expect(dialog().textContent).toContain("Reading the cable maps and circuits");
    expect(dialog().querySelectorAll(".rack-finder-item")).toHaveLength(0);
    await render(usage, true);
    expect(dialog().querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(submit().textContent).toBe("Close");
  });

  it("changes only the reserved ports, and keeps a description when none is given", () => {
    const next = reservePorts(doc, ["p1"], "");
    expect(next.ports.map((item) => item.status)).toEqual(["Reserved", "Free", "Free", "Reserved"]);
    expect(next.ports[0]!.description).toBe("old");
    expect(reservePorts(doc, ["p1"], " Uplink ").ports[0]!.description).toBe("Uplink");
  });
});

describe("Find rack space", () => {
  it("adds a Planned device in the chosen gap with the values entered", async () => {
    const onAdd = vi.fn();
    const onShow = vi.fn();
    await act(async () => root.render(<FindSpaceDialog doc={doc} onAdd={onAdd} onShow={onShow} onClose={() => undefined} />));
    await type(field("Height"), "2");
    await type(field("Power (W)"), "350");
    const radios = dialog().querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios).toHaveLength(2);
    expect(radios[0]!.checked).toBe(true);
    expect(dialog().textContent).toContain("R1 · U1 to U2 · 2U free");
    expect(dialog().textContent).toContain("Power budget: Not recorded");
    await act(async () => radios[1]!.click());
    await act(async () => submit().click());
    const [gap, query] = onAdd.mock.calls[0]!;
    const added = addDeviceInGap(doc, gap, query);
    expect(added.document.devices[1]).toMatchObject({ id: added.id, rack: "R1", position: "4", heightU: "2", status: "Planned", powerTypical: "350", weight: "", face: "Front", fullDepth: "No" });
    expect(validateRackElevation({ ...added.document, devices: added.document.devices.map((item) => ({ ...item, name: item.name || "new" })) }).filter((item) => /overlap|share|same unit/i.test(item.message))).toEqual([]);
    expect(findRackSpace(added.document, { height: 6 }).gaps).toEqual([]);
    await type(field("Height"), "x");
    expect(dialog().textContent).toContain("Enter a height from 1 to 60 rack units.");
    expect(submit().disabled).toBe(true);
  });
});
