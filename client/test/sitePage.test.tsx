/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankCircuit, emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import { emptyRackElevation } from "../../server/src/racks/model.ts";
import { blankStep, emptyRunbook } from "../../server/src/runbooks/model.ts";
import { addSiteLinks, emptyRowChoice, emptySite, withLinkRows, type SiteDocument } from "../../server/src/sites/model.ts";
import { sitePage, type LoadedLink, type SiteOverview } from "../../server/src/sites/page.ts";
import { SiteDocumentPicker } from "../src/sites/SiteDocumentPicker";
import { SitePageView } from "../src/sites/SitePageView";
import { SiteRowsDialog } from "../src/sites/SiteRowsDialog";

const inventory = emptyCircuitInventory("Carriers");
inventory.circuits = [
  { ...blankCircuit("c1"), circuitId: "CKT-A1", carrier: "Example Telecom", aSite: "Lab A" },
  { ...blankCircuit("c2"), circuitId: "CKT-B1", carrier: "Sample Fiber", aSite: "Lab B" },
];

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree: async () => ({ tree: [{ type: "folder", name: "Labs", path: "Labs", children: [{ type: "file", name: "Core.mmd", path: "Labs/Core.mmd" }] }] }),
      diagramMeta: async () => ({ diagrams: [] }),
      listCableMaps: async () => ({ maps: [] }),
      listRackElevations: async () => ({ elevations: [{ path: "Labs/Hall.racks.json", name: "Hall", site: "Lab A" }] }),
      listCircuitInventories: async () => ({ inventories: [{ path: "Carriers.circuits.json", name: "Carriers" }] }),
      listIpPlans: async () => ({ plans: [] }),
      listRunbooks: async () => ({ runbooks: [] }),
      readCircuitInventory: async () => ({ document: inventory }),
    },
  };
});
vi.mock("../src/components/MermaidThumbnail", () => ({ MermaidThumbnail: ({ path }: { path: string }) => <span data-thumb={path} /> }));

let root: Root | null = null;
let host: HTMLDivElement;

async function show(node: ReactNode) {
  await act(async () => {
    root ??= createRoot(host);
    root.render(<MemoryRouter>{node}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const button = (name: string | RegExp) =>
  [...document.querySelectorAll("button")].find((item) => {
    const label = item.getAttribute("aria-label") ?? item.textContent?.trim() ?? "";
    return typeof name === "string" ? label === name : name.test(label);
  });
async function click(target: Element | undefined | null) {
  expect(target).toBeTruthy();
  await act(async () => (target as HTMLElement).click());
}
const box = (name: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);

beforeEach(() => {
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("site page", () => {
  const base = addSiteLinks(emptySite("Lab A"), ["Labs/Core.mmd", "Labs/Hall.racks.json", "Carriers.circuits.json", "Gone.mmd"]);
  base.fields.siteName = "Lab A";

  function overviewOf(doc: SiteDocument): SiteOverview {
    const racks = emptyRackElevation("Hall");
    racks.fields.address = "1 Example Way";
    const change = emptyRunbook("Swap");
    change.steps = [{ ...blankStep("s1", "Implementation"), task: "Swap", target: "Labs/Core.mmd" }];
    const content: Record<string, LoadedLink["content"]> = {
      "Labs/Core.mmd": { kind: "diagrams", source: "flowchart LR\n A", title: "" },
      "Labs/Hall.racks.json": { kind: "racks", document: racks },
      "Carriers.circuits.json": { kind: "circuits", document: inventory },
    };
    const entries = doc.links.map((link): LoadedLink => {
      const found = content[link.path];
      return found ? { link, kind: found.kind, status: "ok", content: found } : { link, kind: "diagrams", status: "missing", message: "This document is not in the library." };
    });
    return {
      path: "Lab A.site.json",
      ...sitePage(doc, entries, { runbooks: [{ path: "Swap.runbook.json", document: change }] }),
      suggestions: [{ path: "Labs/Edge.mmd", kind: "diagrams", name: "Edge", reasons: ["linked from Core"] }],
    };
  }

  const actions = () => ({ onChange: vi.fn<(doc: SiteDocument) => void>(), onInclude: vi.fn(), onReplace: vi.fn() });
  const changed = (spy: ReturnType<typeof actions>) => spy.onChange.mock.lastCall![0];

  it("shows each type that has documents, opens each one, and offers what it found", async () => {
    const spy = actions();
    await show(<SitePageView doc={base} overview={overviewOf(base)} actions={spy} />);
    const headings = [...host.querySelectorAll("h3")].map((item) => item.textContent?.trim());
    expect(headings.map((item) => item?.replace(/[▸▾]/g, ""))).toEqual(["Site details1 of 6", "Upcoming changes 1", "Diagrams 2", "Rack elevations 1", "Circuit inventories 1", "Suggested documents 1"]);
    // A circuit opens its own row in its own document.
    const circuit = [...host.querySelectorAll("a")].find((item) => item.textContent === "CKT-A1");
    expect(circuit?.getAttribute("href")).toMatch(/Carriers\.circuits\.json\?.*row=c1/);
    expect(host.textContent).toContain("Found by its steps: Core (Implementation 1)");
    expect(host.textContent).toContain("linked from Core");
    // Only a click adds a document.
    expect(spy.onChange).not.toHaveBeenCalled();
    await click(button("Add Edge"));
    expect(changed(spy).links.at(-1)).toEqual({ path: "Labs/Edge.mmd" });
    await click(button("Add Swap"));
    expect(changed(spy).links.at(-1)).toEqual({ path: "Swap.runbook.json" });
    await click(button("Fill in the empty details"));
    expect(changed(spy).fields).toMatchObject({ siteName: "Lab A", address: "1 Example Way" });
    // The inventory holds another site too, so the page says how many rows match.
    expect(host.textContent).toContain("Only 1 of 2 circuits match Lab A.");
    await click(button("Only this site's rows"));
    expect(spy.onInclude).toHaveBeenCalledWith({ path: "Carriers.circuits.json" }, true);
  });

  it("offers Remove and Choose another for a missing document, and removes only the link", async () => {
    const spy = actions();
    await show(<SitePageView doc={base} overview={overviewOf(base)} actions={spy} />);
    const broken = host.querySelector('[aria-label="Gone is not available"]')!;
    expect(broken.textContent).toContain("Missing.");
    const [replace, remove] = [...broken.querySelectorAll("button")];
    await click(replace);
    expect(spy.onReplace).toHaveBeenCalledWith({ path: "Gone.mmd" });
    await click(remove);
    expect(changed(spy).links.map((link) => link.path)).toEqual(["Labs/Core.mmd", "Labs/Hall.racks.json", "Carriers.circuits.json"]);
  });

  it("shows only the chosen rows, and says when nothing matches", async () => {
    const part = withLinkRows(base, "Carriers.circuits.json", emptyRowChoice(["Lab A"]));
    await show(<SitePageView doc={part} overview={overviewOf(part)} actions={actions()} />);
    expect(host.textContent).toContain("1 of 2 circuits");
    expect(host.textContent).not.toContain("CKT-B1");
    const none = withLinkRows(base, "Carriers.circuits.json", emptyRowChoice(["Lab C"]));
    await show(<SitePageView doc={none} overview={overviewOf(none)} actions={actions()} />);
    expect(host.textContent).toContain("Nothing matches this site");
    expect(host.textContent).not.toContain("CKT-");
  });

  it("has no building controls in Present or while read-only", async () => {
    for (const props of [{ presenting: true }, { readOnly: true }]) {
      await show(<SitePageView doc={base} overview={overviewOf(base)} actions={actions()} {...props} />);
      expect(host.textContent).not.toContain("Suggested documents");
      expect(button("Add Swap")).toBeUndefined();
      expect(button("Remove")).toBeUndefined();
    }
  });
});

describe("site package dialogs", () => {
  it("adds several documents of different types at once, and marks those already linked", async () => {
    const choose = vi.fn();
    await show(<SiteDocumentPicker linked={["carriers.circuits.json"]} onClose={() => undefined} onChoose={choose} />);
    const options = [...document.querySelectorAll(".site-picker-option")];
    expect(options.map((item) => item.textContent)).toEqual([
      expect.stringContaining("In this package"),
      expect.stringContaining("Core"),
      expect.stringContaining("Hall"),
    ]);
    const inputs = options.map((item) => item.querySelector("input")!);
    expect([inputs[0]!.disabled, inputs[0]!.checked]).toEqual([true, true]);
    await click(inputs[1]);
    await click(inputs[2]);
    await click(button("Add 2 documents"));
    expect(choose).toHaveBeenCalledWith(["Labs/Core.mmd", "Labs/Hall.racks.json"]);
  });

  it("counts the rows as they are chosen and saves names and ticks", async () => {
    const save = vi.fn();
    const props = { kind: "circuits" as const, name: "Carriers", siteName: "Lab A", onClose: () => undefined, onSave: save };
    await show(<SiteRowsDialog link={{ path: "Carriers.circuits.json" }} startWithRows {...props} />);
    const count = () => document.querySelector(".site-rows-count")?.textContent;
    expect(count()).toBe("1 of 2 circuits");
    expect(box("Include CKT-A1 · Example Telecom")?.checked).toBe(true);
    await click(box("Include CKT-B1 · Sample Fiber"));
    expect(count()).toBe("2 of 2 circuits");
    await click(box("Include CKT-A1 · Example Telecom"));
    await click(button("Save choice"));
    expect(save).toHaveBeenCalledWith({ match: ["Lab A"], add: [{ id: "c2", label: "CKT-B1 · Sample Fiber" }], omit: [{ id: "c1", label: "CKT-A1 · Example Telecom" }], vlans: [] });
  });
});
