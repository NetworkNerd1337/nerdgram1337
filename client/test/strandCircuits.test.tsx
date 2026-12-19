/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { addFiberCable, setStrandField } from "../../server/src/cableMap/fiber.ts";
import { emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { circuitDirectory } from "../../server/src/strandCircuits.ts";
import type { LinkedIdUsage } from "../../server/src/linkedIdUsage.ts";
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

describe("circuit inventory Where used: fiber strands", () => {
  const usage: LinkedIdUsage = {
    path: "Carriers.circuits.json",
    diagrams: [],
    ids: {},
    strands: [{ path: "Sites/Campus.cablemap.json", map: "Campus", trunkId: "t1", trunk: "FDR-1", strand: 4, status: "lit", circuit: "EXA-100" }],
  };

  it("lists each strand and opens the cable map on that fiber cable", () => {
    const host = mount(
      <MemoryRouter initialEntries={["/tools/circuits/edit/Carriers.circuits.json"]}>
        <Routes>
          <Route path="/tools/circuits/edit/*" element={<LinkedIdWhereUsed kind="circuit" usage={usage} onRefresh={() => undefined} />} />
          <Route path="/tools/cables/edit/*" element={<ShowState />} />
        </Routes>
      </MemoryRouter>,
    );
    const table = host.querySelector("[data-testid='circuit-strand-uses']");
    expect(table?.textContent).toContain("EXA-100");
    expect(table?.textContent).toContain("FDR-1");
    expect(host.textContent).toContain("1 strand carries a circuit from this inventory.");
    act(() => host.querySelector<HTMLAnchorElement>("a[aria-label='Open strand 4 of FDR-1 in cable map']")?.click());
    expect(host.querySelector("[data-testid='landed']")?.textContent).toBe('/tools/cables/edit/Sites/Campus.cablemap.json {"fiberCable":"t1"}');
  });

  it("says how to add one when no strand carries a circuit, and shows nothing for a cable map", () => {
    const empty = mount(
      <MemoryRouter>
        <LinkedIdWhereUsed kind="circuit" usage={{ ...usage, strands: [] }} onRefresh={() => undefined} />
      </MemoryRouter>,
    );
    expect(empty.textContent).toContain("No fiber strand in the library's cable maps carries a circuit from this inventory.");
    act(() => root?.unmount());
    const cable = mount(
      <MemoryRouter>
        <LinkedIdWhereUsed kind="cable" usage={{ ...usage, path: "Campus.cablemap.json" }} onRefresh={() => undefined} />
      </MemoryRouter>,
    );
    expect(cable.querySelector("[aria-label='Fiber strands']")).toBeNull();
  });
});
