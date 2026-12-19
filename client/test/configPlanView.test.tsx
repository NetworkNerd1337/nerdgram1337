/**
 * @vitest-environment happy-dom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../../server/src/ipplans/model.ts";
import type { IpPlanListItem } from "../src/api";
import { ConfigPlanCheck } from "../src/components/ConfigPlanCheck";
import { ConfigPlanDialog } from "../src/components/ConfigPlanDialog";

const readIpPlan = vi.hoisted(() => vi.fn());
const listIpPlans = vi.hoisted(() => vi.fn());
vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return { ...actual, api: { ...actual.api, readIpPlan, listIpPlans } };
});

function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab plan");
  doc.subnets = [{ ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "10.10.10.0/24", gateway: "10.10.10.1" }];
  doc.vlans = [{ ...(blankRow("vlans", "v10") as IpPlanVlan), vlanId: "10", name: "USERS" }];
  return doc;
}

function listItem(path: string, name: string): IpPlanListItem {
  return { path, name, mtimeMs: 0, subnets: 1, vlans: 1, site: "", owner: "", subnetNames: [], vlanNames: [] };
}

const CONFIG = `interface Vlan10
 ip address 10.10.10.2 255.255.255.0
interface Vlan30
 ip address 10.30.0.1 255.255.255.0
`;

describe("Config explorer check against IP plan view", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    readIpPlan.mockReset();
    listIpPlans.mockReset();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it("lists each difference with its line and a link into the plan", async () => {
    readIpPlan.mockResolvedValue({ path: "Sites/Lab.ipplan.json", hash: "h", document: plan() });
    const shown: number[] = [];
    await act(async () => {
      root!.render(
        <MemoryRouter>
          <ConfigPlanCheck source={CONFIG} format="ios" planPath="Sites/Lab.ipplan.json" onChoosePlan={() => undefined} onShowLine={(line) => shown.push(line)} />
        </MemoryRouter>,
      );
    });
    expect(readIpPlan).toHaveBeenCalledWith("Sites/Lab.ipplan.json");
    expect(host!.textContent).toContain("Checked against Lab plan");
    expect(host!.querySelector(".config-plan-summary")?.textContent).toBe("Read 2 interface addresses and 2 VLANs. 3 differences from the plan.");
    const items = [...host!.querySelectorAll(".config-plan-findings li")];
    expect(items.map((item) => item.querySelector(".config-plan-message")?.textContent)).toEqual([
      "Vlan10: 10.10.10.2 is not the gateway of 10.10.10.0/24. The plan's gateway is 10.10.10.1.",
      "VLAN 30 has interface Vlan30 but is not in the plan.",
      "Vlan30: 10.30.0.1/24 is in no subnet of the plan.",
    ]);
    const links = items.map((item) => item.querySelector<HTMLAnchorElement>("a.rack-plan-open")?.getAttribute("href"));
    expect(links).toEqual([
      "/tools/ipplans/edit/Sites/Lab.ipplan.json?view=subnets",
      "/tools/ipplans/edit/Sites/Lab.ipplan.json?view=vlans",
      "/tools/ipplans/edit/Sites/Lab.ipplan.json?view=subnets",
    ]);
    const line = items[0]?.querySelector<HTMLButtonElement>("button.config-plan-line");
    expect(line?.getAttribute("aria-label")).toBe("Show line 2 in the configuration");
    act(() => line?.click());
    expect(shown).toEqual([2]);
  });

  it("asks for a plan before one is chosen", async () => {
    const choose = vi.fn();
    await act(async () => {
      root!.render(
        <MemoryRouter>
          <ConfigPlanCheck source={CONFIG} format="ios" planPath="" onChoosePlan={choose} onShowLine={() => undefined} />
        </MemoryRouter>,
      );
    });
    expect(readIpPlan).not.toHaveBeenCalled();
    expect(host!.textContent).toContain("Choose an IP and VLAN plan to compare with this configuration.");
    const button = [...host!.querySelectorAll("button")].find((item) => item.textContent === "Choose a plan");
    act(() => button?.click());
    expect(choose).toHaveBeenCalledTimes(1);
  });

  it("chooses a plan from the same list as Add from IP plan, with the keyboard", async () => {
    listIpPlans.mockResolvedValue({ plans: [listItem("Sites/Lab.ipplan.json", "Lab plan"), listItem("Core.ipplan.json", "Core plan")] });
    const chosen: string[] = [];
    await act(async () => {
      root!.render(
        <MemoryRouter>
          <ConfigPlanDialog current="Sites/Lab.ipplan.json" onClose={() => undefined} onChoose={(path) => chosen.push(path)} />
        </MemoryRouter>,
      );
    });
    const options = [...host!.querySelectorAll<HTMLButtonElement>("[role='option']")];
    expect(options.map((option) => option.dataset.path)).toEqual(["Sites/Lab.ipplan.json", "Core.ipplan.json"]);
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    options[0]?.focus();
    const list = host!.querySelector("[role='listbox']")!;
    act(() => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(host!.querySelector("[aria-selected='true']")?.getAttribute("data-path")).toBe("Core.ipplan.json");
    const submit = [...host!.querySelectorAll("button")].find((item) => item.textContent === "Check");
    act(() => submit?.click());
    expect(chosen).toEqual(["Core.ipplan.json"]);
  });
});
