/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { IpPlanTableGrid, type LinkedRack } from "../src/ipplans/IpPlanTableGrid";
import { IpPlanOverview, IpPlanSummaryLine } from "../src/ipplans/IpPlanOverview";
import { ipPlanPrintSections } from "../src/ipplans/download";
import { ipPlanEditorCommands } from "../src/lib/ipPlanCommands";
import {
  blankRow,
  emptyIpPlan,
  type IpPlanDocument,
  type IpPlanHost,
  type IpPlanSubnet,
} from "../../server/src/ipplans/model.ts";
import { blankRow as blankRackRow, emptyRackElevation, type RackDevice } from "../../server/src/racks/model.ts";

/** A synthetic plan. Names and addresses are made up. */
function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.subnets = [
    { ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "10.60.10.0/24", name: "Users", gateway: "10.60.10.1", status: "Active" },
    { ...(blankRow("subnets", "s2") as IpPlanSubnet), prefix: "10.60.99.0/24", name: "Management", gateway: "10.60.99.1", status: "Active" },
  ];
  doc.hosts = [
    { ...(blankRow("hosts", "h1") as IpPlanHost), address: "10.60.10.1", hostname: "core-gw", device: "lab-core-1", role: "Gateway" },
    { ...(blankRow("hosts", "h2") as IpPlanHost), address: "10.60.10.20", hostname: "printer-1", device: "ghost-9", role: "Printer" },
  ];
  doc.rackElevations = ["Racks/Hall.racks.json"];
  return doc;
}

function racks(): LinkedRack[] {
  const document = emptyRackElevation("Hall");
  document.devices = [
    { ...(blankRackRow("devices", "d1") as RackDevice), name: "lab-core-1", mgmtAddress: "10.60.99.11", status: "Active" },
    { ...(blankRackRow("devices", "d2") as RackDevice), name: "lab-access-1", mgmtAddress: "10.60.99.12", status: "Planned" },
  ];
  return [{ path: "Racks/Hall.racks.json", document }];
}

describe("Hosts table", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(node: ReturnType<typeof createElement>) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(createElement(MemoryRouter, null, node));
    });
    return host;
  }

  it("shows the subnet and rack of each host, checks devices, and adds rack management addresses", () => {
    const changes: IpPlanDocument[] = [];
    let linkOpened = 0;
    const el = render(
      createElement(IpPlanTableGrid, {
        doc: plan(),
        table: "hosts",
        onChange: (next) => changes.push(next),
        linkedRacks: racks(),
        onLinkRacks: () => {
          linkOpened += 1;
        },
      }),
    );
    const headers = [...el.querySelectorAll("th")].map((item) => item.textContent);
    expect(headers).toContain("Subnet");
    expect(headers).toContain("Rack");
    const firstRow = el.querySelectorAll("tbody tr")[0]!;
    expect(firstRow.textContent).toContain("10.60.10.0/24");
    const open = firstRow.querySelector("a");
    expect(open?.getAttribute("href")).toBe("/tools/racks/edit/Racks/Hall.racks.json");
    expect(open?.getAttribute("aria-label")).toBe("Open rack elevation Hall.racks.json for lab-core-1");
    // The second host's device is not in a linked rack.
    expect(el.querySelectorAll("tbody tr")[1]!.querySelector("a")).toBeNull();
    expect(el.textContent).toContain("device ghost-9 is not in a linked rack elevation.");
    // The device suggestions list the rack devices.
    const deviceList = [...el.querySelectorAll("datalist")].find((item) => item.id.endsWith("-device"));
    expect([...(deviceList?.querySelectorAll("option") ?? [])].map((item) => item.getAttribute("value"))).toContain("lab-access-1");

    const linkButton = [...el.querySelectorAll("button")].find((item) => item.textContent === "Rack elevations (1)");
    act(() => linkButton?.click());
    expect(linkOpened).toBe(1);

    const add = [...el.querySelectorAll("button")].find((item) => item.textContent === "Add from rack devices");
    act(() => add?.click());
    const next = changes[changes.length - 1]!;
    expect(next.hosts.slice(2).map((row) => [row.address, row.device, row.role, row.interface, row.status])).toEqual([
      ["10.60.99.11", "lab-core-1", "Management", "Mgmt", "Active"],
      ["10.60.99.12", "lab-access-1", "Management", "Mgmt", "Planned"],
    ]);
    expect(el.textContent).toContain("Added 2 hosts from rack device management addresses.");
  });

  it("groups hosts by subnet and skips the device check without linked racks", () => {
    const el = render(createElement(IpPlanTableGrid, { doc: plan(), table: "hosts", onChange: () => undefined }));
    expect([...el.querySelectorAll("th")].map((item) => item.textContent)).not.toContain("Rack");
    expect(el.textContent).not.toContain("not in a linked rack elevation");
    expect([...el.querySelectorAll("button")].some((item) => item.textContent === "Add from rack devices")).toBe(false);
    const select = el.querySelector<HTMLSelectElement>('select[aria-label="Group hosts"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, "subnet");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect([...el.querySelectorAll("tr.cable-group")].map((row) => row.textContent)).toEqual(["10.60.10.0/24 (2)"]);
  });

  it("counts hosts per subnet in the Subnets grid only when the plan has hosts", () => {
    const el = render(createElement(IpPlanTableGrid, { doc: plan(), table: "subnets", onChange: () => undefined }));
    expect([...el.querySelectorAll("th")].map((item) => item.textContent)).toContain("Hosts");
    act(() => root?.unmount());
    host?.remove();
    const empty = { ...plan(), hosts: [] };
    const again = render(createElement(IpPlanTableGrid, { doc: empty, table: "subnets", onChange: () => undefined }));
    expect([...again.querySelectorAll("th")].map((item) => item.textContent)).not.toContain("Hosts");
  });

  it("shows host totals and per-subnet use on the Overview", () => {
    const el = render(createElement("div", null, createElement(IpPlanSummaryLine, { doc: plan() }), createElement(IpPlanOverview, { doc: plan() })));
    expect(el.textContent).toContain("2 hosts");
    expect(el.textContent).toContain("2 hosts, 252 free");
    expect(el.textContent).toContain("0 hosts, 253 free");
  });

  it("prints a Hosts section only when the plan has hosts, and offers Add host", () => {
    expect(ipPlanPrintSections(plan()).map((item) => item.heading)).toContain("Hosts");
    expect(ipPlanPrintSections({ ...plan(), hosts: [] }).map((item) => item.heading)).not.toContain("Hosts");
    let added = 0;
    const noop = () => undefined;
    const commands = ipPlanEditorCommands({
      saved: true,
      readOnly: false,
      onHistory: noop,
      onCreateTemplate: noop,
      onPresent: noop,
      onRename: noop,
      onBookmark: noop,
      onExport: noop,
      onAddSubnet: noop,
      onAddVlan: noop,
      onAddHost: () => {
        added += 1;
      },
      onNextFreeSubnet: noop,
      onConfigSnippets: noop,
    });
    const command = commands.find((item) => item.id === "ipplans.addHost");
    expect(command?.title).toBe("Add host");
    void command?.run({} as never);
    expect(added).toBe(1);
  });
});
