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
import { impactHref } from "../src/lib/impactLinks";
import type { ImpactReport } from "../../server/src/impact.ts";
import { emptyCableMap, normalizeDocument } from "../../server/src/cableMap/model.ts";
import { templateBranchRack } from "../../server/src/racks/templates.ts";

const REPORT: ImpactReport = {
  subject: { kind: "cable", path: "Campus.cablemap.json", document: "Campus", id: "r1", name: "C-1", detail: "" },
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
  totals: { devices: 2, circuits: 1, cabling: 900, addresses: 0, documents: 1 },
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

  it("builds a link that keeps odd names whole", () => {
    const url = new URL(impactHref("circuit", "Sites/WAN & core.circuits.json", "c 1"), "http://localhost");
    expect(url.pathname).toBe("/impact");
    expect(Object.fromEntries(url.searchParams)).toEqual({ kind: "circuit", path: "Sites/WAN & core.circuits.json", id: "c 1" });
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

  it("is on a rack elevation's Devices tab only", () => {
    const doc = templateBranchRack();
    expect(button(render(<RackTableGrid doc={doc} table="devices" onChange={() => undefined} onImpact={() => undefined} />))).toBeDefined();
    act(() => root?.render(<MemoryRouter><RackTableGrid doc={doc} table="racks" onChange={() => undefined} onImpact={() => undefined} /></MemoryRouter>));
    expect(button(document.body)).toBeUndefined();
  });
});
