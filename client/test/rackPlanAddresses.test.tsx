/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanForRack, RackPlanWarning } from "../../server/src/ipplans/rackAddresses.ts";
import { emptyRackElevation } from "../../server/src/racks/model.ts";
import { useRackPlans } from "../src/hooks/useRackPlans";
import { RackTableGrid } from "../src/racks/RackTableGrid";

const readRackPlans = vi.hoisted(() => vi.fn());

vi.mock("../src/api", () => ({
  api: { readRackPlans },
  ApiError: class ApiError extends Error {},
}));

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  readRackPlans.mockReset();
});

function mount(node: React.ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<MemoryRouter>{node}</MemoryRouter>));
  return host;
}

const warning: RackPlanWarning = {
  deviceId: "d1",
  planPath: "Plans/Lab.ipplan.json",
  planName: "Lab plan",
  message: "lab-sw-3: management address 192.0.2.50 is in no subnet of IP plan Lab plan.",
};

describe("rack Devices warnings from linking plans", () => {
  it("lists each plan warning with Open in IP plan on the Devices table", () => {
    const host = mount(<RackTableGrid doc={emptyRackElevation("Lab")} table="devices" onChange={() => undefined} planWarnings={[warning]} />);
    expect(host.querySelector(".cable-warnings")?.textContent).toContain(warning.message);
    const open = host.querySelector<HTMLAnchorElement>("a[aria-label='Open Lab plan in IP plan']");
    expect(open?.textContent).toBe("Open in IP plan");
    expect(open?.getAttribute("href")).toBe("/tools/ipplans/edit/Plans/Lab.ipplan.json");
  });

  it("leaves plan warnings off the other tables", () => {
    const host = mount(<RackTableGrid doc={emptyRackElevation("Lab")} table="racks" onChange={() => undefined} planWarnings={[warning]} />);
    expect(host.textContent).not.toContain(warning.message);
  });
});

function Probe({ path, onPlans }: { path: string; onPlans: (plans: readonly PlanForRack[]) => void }) {
  onPlans(useRackPlans(path));
  return null;
}

describe("useRackPlans", () => {
  it("reads the linking plans for a saved file, again on focus, and nothing for an unsaved one", async () => {
    const plan: PlanForRack = { path: "Lab.ipplan.json", name: "Lab plan", subnets: [], hosts: [] };
    readRackPlans.mockResolvedValue({ path: "Lab.racks.json", plans: [plan] });
    let seen: readonly PlanForRack[] = [];
    mount(<Probe path="Lab.racks.json" onPlans={(plans) => (seen = plans)} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(readRackPlans).toHaveBeenCalledWith("Lab.racks.json");
    expect(seen).toEqual([plan]);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
    });
    expect(readRackPlans).toHaveBeenCalledTimes(2);
    act(() => root?.unmount());
    root = null;
    readRackPlans.mockClear();
    mount(<Probe path="" onPlans={(plans) => (seen = plans)} />);
    expect(seen).toEqual([]);
    expect(readRackPlans).not.toHaveBeenCalled();
  });
});
