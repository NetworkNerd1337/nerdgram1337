/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";
import type { RackCableUse } from "../../server/src/cableMap/rackCheck.ts";
import { CableGrid } from "../src/cable/CableGrid";
import { withRackLinks } from "../src/lib/cableRackLinks";
import { RackCableWhereUsed } from "../src/racks/RackCableWhereUsed";

const readRackCableUse = vi.hoisted(() => vi.fn());

vi.mock("../src/api", () => ({
  api: { readRackCableUse },
  ApiError: class ApiError extends Error {},
}));

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  readRackCableUse.mockReset();
});

function mount(node: React.ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<MemoryRouter>{node}</MemoryRouter>));
  return host;
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function button(host: HTMLElement, name: string): HTMLButtonElement | undefined {
  return [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim().startsWith(name));
}

describe("cable map rack elevation links", () => {
  it("adds and drops the rackElevations key", () => {
    const map = emptyCableMap("Hall");
    const linked = withRackLinks(map, ["Racks/Hall A.racks.json"]);
    expect(linked.rackElevations).toEqual(["Racks/Hall A.racks.json"]);
    expect("rackElevations" in withRackLinks(linked, [])).toBe(false);
  });

  it("shows a Rack elevations button with the link count, and the rack warnings with the schedule's own", () => {
    const opened = vi.fn();
    const doc = withRackLinks(emptyCableMap("Hall"), ["A.racks.json", "B.racks.json"]);
    const host = mount(
      <CableGrid
        doc={doc}
        onChange={() => undefined}
        onLinkRacks={opened}
        rackWarnings={[{ runId: "r1", message: "C-1: rack R9 at the A end is not in the linked rack elevations." }]}
      />,
    );
    const link = button(host, "Rack elevations");
    expect(link?.textContent).toBe("Rack elevations (2)");
    act(() => link?.click());
    expect(opened).toHaveBeenCalledTimes(1);
    expect(host.querySelector(".cable-warnings")?.textContent).toContain("C-1: rack R9 at the A end is not in the linked rack elevations.");
  });

  it("leaves the button out when the editor does not offer it", () => {
    const host = mount(<CableGrid doc={emptyCableMap("Hall")} onChange={() => undefined} />);
    expect(button(host, "Rack elevations")).toBeUndefined();
  });
});

describe("rack elevation Where used", () => {
  const use: RackCableUse = {
    path: "Racks/Hall A.racks.json",
    maps: [
      { path: "Maps/Hall.cablemap.json", name: "Hall" },
      { path: "Maps/Annex.cablemap.json", name: "Annex" },
    ],
    panels: [
      {
        deviceId: "d1",
        name: "PP-1",
        rack: "R1",
        units: "U40",
        ports: ["1", "2", "3"],
        maps: [
          { path: "Maps/Hall.cablemap.json", name: "Hall", ports: 2 },
          { path: "Maps/Annex.cablemap.json", name: "Annex", ports: 1 },
        ],
      },
      { deviceId: "d2", name: "PP-2", rack: "R1", units: "U39", ports: [], maps: [] },
    ],
  };

  it("lists the linked cable maps and each patch panel's ports", async () => {
    readRackCableUse.mockResolvedValue(use);
    const host = mount(<RackCableWhereUsed path="Racks/Hall A.racks.json" />);
    await settle();
    expect(readRackCableUse).toHaveBeenCalledWith("Racks/Hall A.racks.json");
    expect(host.textContent).toContain("2 cable maps link this rack elevation.");
    const rows = [...host.querySelectorAll("[data-testid='rack-panel-ports'] tbody tr")];
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("3 ports");
    expect(rows[0]?.textContent).toContain("1, 2, 3");
    expect(rows[1]?.textContent).toContain("0 ports");
    const open = host.querySelector<HTMLAnchorElement>("a[aria-label='Open Hall in cable map, 2 ports on PP-1']");
    expect(open?.getAttribute("href")).toBe("/tools/cables/edit/Maps/Hall.cablemap.json");
  });

  it("explains how to link a rack elevation when no cable map does, and reads again on Refresh", async () => {
    readRackCableUse.mockResolvedValue({ path: "R.racks.json", maps: [], panels: [] });
    const host = mount(<RackCableWhereUsed path="R.racks.json" />);
    await settle();
    expect(host.querySelector(".empty-state")?.textContent).toContain("Rack elevations");
    act(() => button(host, "Refresh")?.click());
    await settle();
    expect(readRackCableUse).toHaveBeenCalledTimes(2);
  });

  it("asks to save a rack elevation that has no file, and reads nothing", () => {
    const host = mount(<RackCableWhereUsed path="" />);
    expect(host.textContent).toContain("Save this rack elevation first.");
    expect(readRackCableUse).not.toHaveBeenCalled();
    expect(button(host, "Refresh")?.disabled).toBe(true);
  });
});
