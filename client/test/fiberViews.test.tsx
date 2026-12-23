/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addClosure, addFiberCable, addSplice } from "../../server/src/cableMap/fiber.ts";
import { emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { FiberSplicesView } from "../src/cable/FiberSplicesView";
import { FiberStrandsView } from "../src/cable/FiberStrandsView";
import { fiberExportName, fiberPages, fiberReportRows } from "../src/cable/fiberDownload";
import { cableEditorCommands } from "../src/lib/cableCommands";
import { viewTitle } from "../src/cable/titles";
import { confirmChoice } from "../src/lib/confirmChoice";
import { cableShareHtml } from "../src/lib/shareCable";

vi.mock("../src/lib/confirmChoice", () => ({
  confirmChoice: vi.fn(async () => true),
}));

/** A map with two fiber cables joined at one splice point. */
function splicedMap(): CableMapDocument {
  let doc = emptyCableMap("Fiber lab");
  const first = addFiberCable(doc, { label: "FDR-1", media: "OS2", strands: 12, strandsPerTube: 12, aEnd: "MDF-FP1", zEnd: "SC-1" });
  doc = first.doc;
  const second = addFiberCable(doc, { label: "DST-1", media: "OS2", strands: 12, strandsPerTube: 6, aEnd: "SC-1", zEnd: "Building 3" });
  doc = second.doc;
  const closure = addClosure(doc, { label: "SC-1" });
  doc = closure.doc;
  doc = addSplice(doc, closure.id).doc;
  return doc;
}

function Harness({ start, view }: { start: CableMapDocument; view: "strands" | "splices" }) {
  const [doc, setDoc] = useState(start);
  const [id, setId] = useState("");
  return view === "strands" ? (
    <FiberStrandsView doc={doc} readOnly={false} onChange={setDoc} cableId={id} onCable={setId} />
  ) : (
    <FiberSplicesView doc={doc} readOnly={false} onChange={setDoc} closureId={id} onClosure={setId} />
  );
}

function button(host: ParentNode, text: string): HTMLButtonElement {
  const match = [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === text);
  if (!match) throw new Error(`No button ${text}`);
  return match;
}

describe("fiber strands and splices tabs", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.mocked(confirmChoice).mockClear();
  });

  function mount(start: CableMapDocument, view: "strands" | "splices"): HTMLElement {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(<MemoryRouter><Harness start={start} view={view} /></MemoryRouter>));
    return host;
  }

  it("lists the views in tab order with their titles", () => {
    const views = cableEditorCommands({
      saved: true,
      readOnly: false,
      view: "strands",
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onCheckNeighbors: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
    })
      .filter((command) => command.id.startsWith("cable.view."))
      .map((command) => [command.id.slice("cable.view.".length), command.title]);
    expect(views).toEqual([
      ["grid", "Cable schedule"],
      ["connection", "Connection view"],
      ["trace", "Trace a cable"],
      ["racks", "Rack and panel"],
      ["hierarchy", "Hierarchy"],
      ["strands", "Fiber strands"],
      ["splices", "Splices"],
    ]);
    expect(viewTitle("strands")).toBe("Fiber strands");
    expect(viewTitle("splices")).toBe("Splices");
  });

  it("adds a fiber cable from the empty state and shows its strands in color", async () => {
    const host = mount(emptyCableMap("Empty"), "strands");
    expect(host.textContent).toContain("No fiber cables yet.");
    await act(async () => button(host, "Add fiber cable").click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']");
    expect(dialog?.textContent).toContain("Add a schedule row for each strand");
    await act(async () => button(dialog as HTMLElement, "Add fiber cable").click());
    expect(document.querySelector("[role='dialog']")).toBeNull();
    const rows = host.querySelectorAll(".fiber-table tbody tr");
    expect(rows).toHaveLength(24);
    expect(rows[0]?.textContent).toContain("Blue");
    expect(host.querySelector(".fiber-picture svg [data-strand='24']")).toBeTruthy();
    expect(host.querySelector(".fiber-picture")?.getAttribute("tabindex")).toBe("0");
  });

  it("traces a strand across the splice point", async () => {
    const host = mount(splicedMap(), "strands");
    await act(async () => host.querySelector<HTMLButtonElement>("button[aria-label^='Trace'][aria-label$=' 1']")?.click());
    const trace = host.querySelector(".fiber-trace");
    expect(trace?.textContent).toContain("MDF-FP1");
    expect(trace?.textContent).toContain("SC-1");
    expect(trace?.textContent).toContain("Building 3");
    expect(host.querySelector(".fiber-table tr.is-traced")).toBeTruthy();
  });

  it("asks before deleting a fiber cable", async () => {
    const host = mount(splicedMap(), "strands");
    await act(async () => button(host, "Delete fiber cable").click());
    expect(confirmChoice).toHaveBeenCalledWith(expect.objectContaining({ title: "Delete fiber cable", danger: true }));
    const select = host.querySelector<HTMLSelectElement>(".cable-toolbar select");
    expect([...(select?.options ?? [])].map((option) => option.textContent)).toEqual(["DST-1 (12)"]);
  });

  it("shows the splice point, its cables, its splices, and the diagram", async () => {
    const host = mount(splicedMap(), "splices");
    expect(host.querySelector(".fiber-cables legend")?.textContent).toBe("Fiber cables in this splice point");
    const boxes = host.querySelectorAll<HTMLInputElement>(".fiber-cable-checks input[type='checkbox']");
    expect(boxes).toHaveLength(2);
    expect([...boxes].every((box) => box.checked)).toBe(true);
    expect(host.querySelectorAll(".fiber-table tbody tr")).toHaveLength(1);
    expect(host.querySelector(".fiber-picture svg [data-splice]")).toBeTruthy();
    await act(async () => button(host, "Add splice").click());
    expect(host.querySelectorAll(".fiber-table tbody tr")).toHaveLength(2);
  });

  it("shows an empty state with no splice points and adds one", async () => {
    const host = mount(emptyCableMap("Empty"), "splices");
    expect(host.textContent).toContain("No splice points yet");
    await act(async () => button(host, "Add splice point").click());
    expect(host.querySelector<HTMLSelectElement>(".cable-toolbar select")?.value).toBeTruthy();
  });
});

describe("fiber exports", () => {
  it("names files by kind and builds report rows", () => {
    expect(fiberExportName("Fiber lab", "strands", "csv")).toBe("Fiber lab-strands.csv");
    expect(fiberExportName("Fiber lab", "splices", "pdf")).toBe("Fiber lab-splices.pdf");
    const doc = splicedMap();
    const strands = fiberReportRows(doc, "strands");
    expect(strands[0]?.[0]).toBe("Cable");
    expect(strands).toHaveLength(1 + 24);
    const splices = fiberReportRows(doc, "splices");
    expect(splices).toHaveLength(2);
    expect(fiberPages(doc, "strands")).toHaveLength(2);
    expect(fiberPages(doc, "splices")).toHaveLength(1);
  });

  it("adds fiber pictures and reports to the share page with no theme variables", () => {
    const { html } = cableShareHtml(splicedMap(), { background: "#333333", foreground: "#f4f6f8" });
    expect(html).toContain("<h2>Fiber cable FDR-1</h2>");
    expect(html).toContain("<h2>Strand report</h2>");
    expect(html).toContain("<h2>Splices in SC-1</h2>");
    expect(html).toContain("<h2>Splice report</h2>");
    expect(html).not.toContain("var(--");
    expect(html).toContain("#f4f6f8");
  });

  it("leaves fiber sections out of a map with no fiber", () => {
    const { html } = cableShareHtml(emptyCableMap("Plain"), { background: "#ffffff" });
    expect(html).not.toContain("Strand report");
    expect(html).not.toContain("Splice report");
  });
});
