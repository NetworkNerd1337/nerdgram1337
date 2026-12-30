/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImpactReportView } from "../src/components/ImpactReportView";
import { CableGrid } from "../src/cable/CableGrid";
import { RackTableGrid } from "../src/racks/RackTableGrid";
import { impactItems, isImpactItem } from "../src/lib/impactItems";
import { impactHref, impactItemsHref } from "../src/lib/impactLinks";
import type { ImpactReport } from "../../server/src/impact.ts";
import { emptyCableMap, normalizeDocument } from "../../server/src/cableMap/model.ts";
import { templateBranchRack } from "../../server/src/racks/templates.ts";

const REPORT: ImpactReport = {
  subject: { kind: "cable", path: "Campus.cablemap.json", document: "Campus", id: "r1", name: "C-1", detail: "" },
  subjects: [{ kind: "cable", path: "Campus.cablemap.json", document: "Campus", id: "r1", name: "C-1", detail: "" }],
  locations: ["Rack R1"],
  power: [],
  devices: [
    {
      name: "rtr1",
      rack: "R1",
      place: { kind: "racks", path: "Hall.racks.json", target: { view: "devices", row: "d3", field: "name" } },
      lost: [{ where: "Cable C-1", port: "Gi0/0", place: { kind: "cablemap", path: "Campus.cablemap.json", target: { cable: "C-1" } } }],
      lostCount: 1,
      keeps: 0,
    },
    { name: "sw9", rack: "", lost: [], lostCount: 0, keeps: 2 },
  ],
  circuits: [{ id: "EXA-7", carrier: "", status: "", a: "", z: "", why: "Carried on Cable C-1", listed: false, document: "", place: { kind: "cablemap", path: "Campus.cablemap.json" } }],
  cabling: [{ where: "Cable C-2", from: "PP-01 1", to: "PP-02 1", status: "installed", document: "Campus", direct: false, place: { kind: "cablemap", path: "Campus.cablemap.json", target: { cable: "C-2" } } }],
  addresses: [],
  documents: [{ kind: "diagram", path: "wan.mmd", name: "wan", uses: [{ where: "Line 4", names: "Cable C-1", target: { line: 4 } }], count: 5 }],
  totals: { power: 0, powerDown: 0, devices: 2, circuits: 1, cabling: 900, addresses: 0, documents: 1 },
  notes: ["A note."],
};

describe("impact view", () => {
  let root: Root | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });
  function render(node: ReactNode) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(<MemoryRouter>{node}</MemoryRouter>));
    return host;
  }
  const button = (host: HTMLElement) => [...host.querySelectorAll("button")].find((item) => item.textContent === "Impact");

  it("lists each table with links, totals, and what is cut", () => {
    const host = render(<ImpactReportView report={REPORT} />);
    expect([...host.querySelectorAll("h2")].map((item) => item.textContent)).toEqual(["Devices 2", "Circuits 1", "Cabling 900", "Documents to check 1"]);
    expect(host.textContent).toContain("None recorded");
    expect(host.textContent).toContain("Keeps 2");
    expect(host.textContent).toContain("No circuit inventory");
    expect(host.textContent).toContain("Further along the path");
    expect(host.textContent).toContain("The first 1 of 900 are listed.");
    expect(host.textContent).toContain("+2 more");
    const hrefs = [...host.querySelectorAll("a")].map((item) => item.getAttribute("href"));
    expect(hrefs[0]).toContain("Hall.racks.json?view=devices&row=d3&field=name");
    expect(hrefs[1]).toContain("Campus.cablemap.json?cable=C-1");
    expect(hrefs.at(-1)).toContain("line=4");
  });

  it("shows a PDU's power table first, with what it cannot tell", () => {
    const place = (row: string): ImpactReport["power"][number]["place"] => ({ kind: "racks", path: "Hall.racks.json", target: { view: "devices", row, field: "name" } });
    const host = render(
      <ImpactReportView
        report={{
          ...REPORT,
          subject: { ...REPORT.subject, kind: "pdu", name: "PDU-A" },
          subjects: [{ ...REPORT.subject, kind: "pdu", name: "PDU-A" }],
          power: [
            { name: "sw1", rack: "R1", status: "Active", supplies: [{ psu: 1, outlet: "4" }], keeps: [], outcome: "down", why: "", place: place("d1") },
            { name: "sw2", rack: "R1", status: "", supplies: [{ psu: 1, outlet: "" }], keeps: [], outcome: "check", why: "2 power supplies, but only 1 names a PDU", place: place("d2") },
            { name: "sw3", rack: "R1", status: "", supplies: [{ psu: 2, outlet: "" }], keeps: ["PDU-B"], outcome: "stays", why: "", place: place("d3") },
          ],
          addresses: [{ device: "sw1", address: "10.0.0.2", hostname: "", interface: "", document: "Plan", place: { kind: "ipplan", path: "Plan.ipplan.json" } }],
          totals: { ...REPORT.totals, power: 3, powerDown: 1, addresses: 1 },
        }}
      />,
    );
    expect([...host.querySelectorAll("h2")].map((item) => item.textContent)).toEqual(["Power 3", "Connected devices 2", "Circuits 1", "Cabling 900", "Addresses 1", "Documents to check 1"]);
    expect(host.querySelector(".impact-totals")!.textContent).toContain("1 device loses power2 connected devices");
    const cells = [...host.querySelector("table")!.querySelectorAll("tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent));
    expect(cells).toEqual([
      ["sw1", "Loses power", "PSU 1, outlet 4", "None recorded", "R1", "Active"],
      ["sw2", "Check2 power supplies, but only 1 names a PDU", "PSU 1", "None recorded", "R1", "—"],
      ["sw3", "Stays up", "PSU 2", "PDU-B", "R1", "—"],
    ]);
  });

  it("builds a link that keeps odd names whole", () => {
    const url = new URL(impactHref("circuit", "Sites/WAN & core.circuits.json", "c 1"), "http://localhost");
    expect(url.pathname).toBe("/impact");
    expect(Object.fromEntries(url.searchParams)).toEqual({ kind: "circuit", path: "Sites/WAN & core.circuits.json", id: "c 1" });
  });

  it("keeps several things in the address, and drops one with a missing part", () => {
    const items = [{ kind: "pdu", path: "Site A/Hall.racks.json", id: "p1" }, { kind: "cable", path: "C&D.cablemap.json", id: "r+2" }];
    expect(impactItems(new URL(impactItemsHref(items), "http://x").searchParams)).toEqual(items);
    expect(impactItems(new URLSearchParams("kind=pdu&path=Hall.racks.json"))).toEqual([]);
    expect(impactItemsHref([])).toBe("/impact");
    const subject = { kind: "pdu" as const, path: "Site A/Hall.racks.json", id: "p1", name: "PDU-A" };
    expect([items[0]!, { ...items[0]!, id: "pdu-a" }, { ...items[0]!, id: "p2" }].map((item) => isImpactItem(item, subject))).toEqual([true, true, false]);
  });

  it("names the PDU of each power supply when several are chosen", () => {
    const pdu = (name: string) => ({ ...REPORT.subject, kind: "pdu" as const, name });
    const host = render(
      <ImpactReportView
        report={{
          ...REPORT,
          subject: pdu("PDU-A"),
          subjects: [pdu("PDU-A"), pdu("PDU-B")],
          power: [{ name: "sw1", rack: "R1", status: "", supplies: [{ psu: 1, outlet: "4", pdu: "PDU-A" }, { psu: 2, outlet: "", pdu: "PDU-B" }], keeps: [], outcome: "down", why: "", place: { kind: "racks", path: "Hall.racks.json" } }],
          totals: { ...REPORT.totals, power: 1, powerDown: 1 },
        }}
      />,
    );
    expect(host.querySelector("table")!.textContent).toContain("PSU 1 on PDU-A, outlet 4; PSU 2 on PDU-B");
  });

  it("opens from the focused row, and only with a file to read", () => {
    const doc = normalizeDocument({ ...emptyCableMap("Campus"), runs: [{ id: "r1", label: "C-1" }] })!;
    const onImpact = vi.fn();
    const host = render(<CableGrid doc={doc} onChange={() => undefined} onImpact={onImpact} />);
    expect(button(host)!.disabled).toBe(true);
    act(() => host.querySelector<HTMLInputElement>('[data-cable-cell^="r1:"]')!.focus());
    act(() => button(host)!.click());
    expect(onImpact).toHaveBeenCalledWith("r1");
    act(() => root?.render(<MemoryRouter><CableGrid doc={doc} onChange={() => undefined} /></MemoryRouter>));
    expect(button(host)).toBeUndefined();
  });

  it("is on a rack elevation's Devices and Power tabs only", () => {
    const doc = templateBranchRack();
    expect(button(render(<RackTableGrid doc={doc} table="devices" onChange={() => undefined} onImpact={() => undefined} />))).toBeDefined();
    act(() => root?.render(<MemoryRouter><RackTableGrid doc={doc} table="racks" onChange={() => undefined} onImpact={() => undefined} /></MemoryRouter>));
    expect(button(document.body)).toBeUndefined();
    const onImpact = vi.fn();
    act(() => root?.render(<MemoryRouter><RackTableGrid key="p" doc={doc} table="pdus" onChange={() => undefined} onImpact={onImpact} /></MemoryRouter>));
    const id = doc.pdus[0]!.id;
    act(() => document.querySelector<HTMLInputElement>(`[data-rack-cell^="pdus:${id}:"]`)!.focus());
    act(() => button(document.body)!.click());
    expect(onImpact).toHaveBeenCalledWith("pdu", id);
  });
});
