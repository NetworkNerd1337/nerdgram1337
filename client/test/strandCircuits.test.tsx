/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { addFiberCable, setStrandField } from "../../server/src/cableMap/fiber.ts";
import { addRun, updateRun } from "../../server/src/cableMap/grid.ts";
import { emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { blankCircuit } from "../../server/src/circuits/model.ts";
import { circuitDirectory } from "../../server/src/strandCircuits.ts";
import type { LinkedIdUsage } from "../../server/src/linkedIdUsage.ts";
import { CableGrid } from "../src/cable/CableGrid";
import { FiberStrandsView } from "../src/cable/FiberStrandsView";
import { LinkedIdWhereUsed } from "../src/components/LinkedIdWhereUsed";
import type { CircuitDirectory } from "../src/hooks/useCircuitDirectory";

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function mount(node: React.ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

/** One fiber cable with a known circuit on strand 1 and an unknown one on strand 2. */
function strandMap(): { doc: CableMapDocument; id: string } {
  const added = addFiberCable(emptyCableMap("Campus"), { label: "FDR-1", media: "OS2", strands: 12, strandsPerTube: 12, aEnd: "MDF", zEnd: "IDF" });
  let doc = setStrandField(added.doc, added.id, 1, "circuit", "exa-100");
  doc = setStrandField(doc, added.id, 2, "circuit", "LOCAL-9");
  return { doc, id: added.id };
}

function directory(inventories: { path: string; circuitIds: string[] }[]): CircuitDirectory {
  const ids = circuitDirectory(inventories);
  return { ids, list: [...ids.values()].map((home) => home.id).sort(), inventories: inventories.length };
}

function strands(circuits: CircuitDirectory | null): HTMLElement {
  const { doc, id } = strandMap();
  return mount(
    <MemoryRouter>
      <FiberStrandsView doc={doc} readOnly={false} onChange={() => undefined} cableId={id} onCable={() => undefined} circuits={circuits} />
    </MemoryRouter>,
  );
}

describe("fiber strand circuits", () => {
  it("suggests library circuit IDs in the Circuit cell and in Bulk edit", () => {
    const host = strands(directory([{ path: "Carriers.circuits.json", circuitIds: ["EXA-200", "EXA-100"] }]));
    const cell = host.querySelector<HTMLInputElement>("input[aria-label='Circuit for strand 1']");
    const listId = cell?.getAttribute("list");
    expect(listId).toBeTruthy();
    const options = [...host.querySelectorAll(`datalist[id='${listId}'] option`)].map((option) => option.getAttribute("value"));
    expect(options).toEqual(["EXA-100", "EXA-200"]);
  });

  it("warns about a strand circuit no inventory defines, and links a known one", () => {
    const host = strands(directory([{ path: "Wan/Carriers.circuits.json", circuitIds: ["EXA-100"] }]));
    expect(host.querySelector(".cable-warnings")?.textContent).toContain(
      "Strand 2 of FDR-1 carries LOCAL-9, which is not in any circuit inventory.",
    );
    const open = host.querySelector<HTMLAnchorElement>("a[aria-label='Open EXA-100 in circuit inventory']");
    expect(open?.getAttribute("href")).toBe("/tools/circuits/edit/Wan/Carriers.circuits.json");
    expect(host.querySelectorAll(".fiber-circuit-open")).toHaveLength(1);
  });

  it("checks nothing while the library has no inventory or the list is unread", () => {
    for (const circuits of [directory([]), null]) {
      const host = strands(circuits);
      expect(host.textContent).not.toContain("not in any circuit inventory");
      expect(host.querySelector(".fiber-circuit-open")).toBeNull();
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
    const host = strands(null);
    expect(host.querySelector("input[aria-label='Circuit for strand 1']")?.getAttribute("list")).toBeNull();
  });
});

function ShowState() {
  const location = useLocation();
  return <p data-testid="landed">{`${location.pathname} ${JSON.stringify(location.state)}`}</p>;
}

describe("circuit inventory Where used: physical path", () => {
  const route = { from: "MDF · FPP-1 1", to: "IDF · FPP-2 1", splices: ["SC-1"], totalLoss: 0.08 };
  const usage: LinkedIdUsage = {
    path: "Carriers.circuits.json",
    diagrams: [],
    ids: {},
    strands: [{ path: "Sites/Campus.cablemap.json", map: "Campus", trunkId: "t1", trunk: "FDR-1", strand: 4, status: "lit", circuit: "EXA-100", route }],
    runs: [
      { path: "Sites/Campus.cablemap.json", map: "Campus", runId: "r1", label: "C-12", from: "MDF R1 FPP-1 4", to: "IDF R2 FPP-2 4", status: "installed", circuit: "EXA-100" },
      {
        path: "Sites/Campus.cablemap.json",
        map: "Campus",
        runId: "r2",
        label: "C-13",
        from: "MDF",
        to: "IDF",
        status: "",
        circuit: "EXA-200",
        via: { trunkId: "t1", trunk: "FDR-1", strand: 5 },
      },
    ],
  };
  const circuits = [
    { ...blankCircuit("c1"), circuitId: "EXA-200", zSite: "Branch" },
    { ...blankCircuit("c2"), circuitId: "EXA-100", aSite: "HQ", aDemarc: "MPOE rack 1", aDevice: "edge-1", aPort: "Gi0/1", zSite: "Carrier POP" },
  ];

  function where(value: LinkedIdUsage) {
    return mount(
      <MemoryRouter initialEntries={["/tools/circuits/edit/Carriers.circuits.json"]}>
        <Routes>
          <Route
            path="/tools/circuits/edit/*"
            element={<LinkedIdWhereUsed kind="circuit" usage={value} circuits={circuits} onRefresh={() => undefined} />}
          />
          <Route path="/tools/cables/edit/*" element={<ShowState />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("groups runs and strands by circuit in inventory order, with the inventory's ends", () => {
    const host = where(usage);
    expect(host.textContent).toContain("2 circuits have a physical path: 2 cable runs and 1 fiber strand.");
    const groups = [...host.querySelectorAll("[data-testid='circuit-path-group']")];
    expect(groups.map((group) => group.querySelector(".ipplan-mono")?.textContent)).toEqual(["EXA-200", "EXA-100"]);
    expect(groups[0]?.textContent).toContain("via strand 5 of FDR-1");
    expect(groups[1]?.querySelector(".circuit-path-ends")?.textContent).toContain("HQ · MPOE rack 1 · edge-1 Gi0/1");
    expect(groups[1]?.textContent).toContain("Strand 4 of FDR-1");
    expect(groups[1]?.textContent).toContain("SC-1");
    expect(groups[1]?.textContent).toContain("0.08 dB total");
    expect(groups[1]?.textContent).toContain("MDF R1 FPP-1 4");
  });

  it("opens a strand on its fiber cable and a run on the schedule filtered to its Cable ID", () => {
    let host = where(usage);
    act(() => host.querySelector<HTMLAnchorElement>("a[aria-label='Open strand 4 of FDR-1 in cable map']")?.click());
    expect(host.querySelector("[data-testid='landed']")?.textContent).toBe('/tools/cables/edit/Sites/Campus.cablemap.json {"fiberCable":"t1"}');
    act(() => root?.unmount());
    host = where(usage);
    act(() => host.querySelector<HTMLAnchorElement>("a[aria-label='Open cable C-12 in cable map']")?.click());
    expect(host.querySelector("[data-testid='landed']")?.textContent).toBe('/tools/cables/edit/Sites/Campus.cablemap.json {"cableRun":"C-12"}');
  });

  it("says how to add one when nothing carries a circuit, and shows nothing for a cable map", () => {
    const empty = where({ ...usage, strands: [], runs: [] });
    expect(empty.textContent).toContain("No cable run or fiber strand in the library's cable maps carries a circuit from this inventory.");
    act(() => root?.unmount());
    const cable = mount(
      <MemoryRouter>
        <LinkedIdWhereUsed kind="cable" usage={{ ...usage, path: "Campus.cablemap.json" }} onRefresh={() => undefined} />
      </MemoryRouter>,
    );
    expect(cable.querySelector("[aria-label='Physical path']")).toBeNull();
  });
});

describe("cable schedule circuits", () => {
  function schedule(circuits: CircuitDirectory | null, initialFilter = "") {
    let doc = addRun(emptyCableMap("Campus"));
    doc = addRun(doc);
    doc = updateRun(doc, doc.runs[0]!.id, "label", "C-1");
    doc = updateRun(doc, doc.runs[0]!.id, "circuit", "exa-100");
    doc = updateRun(doc, doc.runs[1]!.id, "label", "C-2");
    doc = updateRun(doc, doc.runs[1]!.id, "circuit", "LOCAL-9");
    return mount(
      <MemoryRouter>
        <CableGrid doc={doc} onChange={() => undefined} circuits={circuits} initialFilter={initialFilter} />
      </MemoryRouter>,
    );
  }

  it("suggests library circuit IDs, links a known one, and warns about an unknown one", () => {
    const host = schedule(directory([{ path: "Carriers.circuits.json", circuitIds: ["EXA-100", "EXA-200"] }]));
    const cell = host.querySelector<HTMLInputElement>("input[aria-label='Circuit for C-1']");
    expect(cell?.value).toBe("exa-100");
    const options = [...(host.querySelector(`datalist#${CSS.escape(cell?.getAttribute("list") ?? "")}`)?.querySelectorAll("option") ?? [])];
    expect(options.map((option) => option.value)).toEqual(["EXA-100", "EXA-200", "LOCAL-9"]);
    expect(host.querySelector("a[aria-label='Open EXA-100 in circuit inventory']")?.getAttribute("href")).toContain("Carriers.circuits.json");
    expect(host.querySelector("a[aria-label='Open LOCAL-9 in circuit inventory']")).toBeNull();
    expect(host.textContent).toContain("C-2 carries LOCAL-9, which is not in any circuit inventory.");
    expect(host.textContent).not.toContain("C-1 carries");
  });

  it("checks nothing while the library has no inventory or the list is unread", () => {
    expect(schedule(directory([])).textContent).not.toContain("which is not in any circuit inventory");
    act(() => root?.unmount());
    expect(schedule(null).textContent).not.toContain("which is not in any circuit inventory");
  });

  it("opens filtered to a Cable ID", () => {
    const host = schedule(null, "C-2");
    expect(host.querySelector("input[aria-label='Circuit for C-2']")).not.toBeNull();
    expect(host.querySelector("input[aria-label='Circuit for C-1']")).toBeNull();
  });
});
