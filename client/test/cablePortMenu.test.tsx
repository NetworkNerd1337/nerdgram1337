/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { CableEditor } from "../src/cable/CableEditor";
import { RackView } from "../src/cable/CableViews";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { closeLibraryMenu } from "../src/lib/libraryMenu";
import { menuItem, menuLabels, rightClick } from "./libraryMenuHelp";

vi.mock("../src/hooks/useCircuitDirectory", () => ({
  useCircuitDirectory: () => ({ inventories: 1, list: ["CKT-1"], ids: new Map([["ckt-1", { id: "CKT-1", path: "Lab/WAN.circuits.json" }]]) }),
}));
vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  api: {
    linkedIdUsage: vi.fn(async () => ({ path: "", diagrams: [], ids: {} })),
    readCableMap: vi.fn(async () => ({ path: "Lab.cablemap.json", hash: "abc", document: map() })),
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({})),
    releaseLock: vi.fn(async () => undefined),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
  },
}));

/** Two labeled cables and one with no ID, on a 6-port panel. */
function map(): CableMapDocument {
  const doc = emptyCableMap("Lab");
  doc.panelSize = 6;
  doc.runs = ["LAB-1", "LAB-2", ""].map((label, index) => {
    const run = { ...blankRun(`r${index + 1}`), label, circuit: index === 1 ? "CKT-1" : "" };
    run.source = { ...run.source, room: "MDF", rack: "R1", panel: "PP1", port: String(index + 1) };
    return run;
  });
  return doc;
}

describe("Rack and panel port menu", () => {
  let root: Root | null = null;
  let where = "";
  function Where() {
    const { pathname, search } = useLocation();
    where = pathname + search;
    return null;
  }
  const port = (host: HTMLElement, name: string) => [...host.querySelectorAll<HTMLElement>(".cable-port")].find((item) => item.textContent === name)!;
  const tab = (host: HTMLElement, name: string) => act(() => [...host.querySelectorAll<HTMLElement>("[role='tab']")].find((item) => item.textContent === name)!.click());
  const choose = (label: string) => act(() => menuItem(label)!.click());

  afterEach(() => {
    act(() => closeLibraryMenu());
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  async function open(): Promise<HTMLElement> {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/tools/cables/edit/Lab.cablemap.json"]}>
          <Where />
          <CommandPaletteRoot>
            <CableEditor filePath="Lab.cablemap.json" />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    tab(host, "Rack and panel");
    return host;
  }

  it("opens the same menu from a right-click and a click, and only on a port with a named cable", async () => {
    const host = await open();
    expect(rightClick(port(host, "2")).defaultPrevented).toBe(true);
    expect(menuLabels()).toEqual(["Show in schedule", "Trace", "Impact", "Open in circuit inventory"]);
    expect(document.querySelector(".library-menu-title")?.textContent).toBe("LAB-2");
    act(() => closeLibraryMenu());
    act(() => port(host, "2").click());
    expect(menuLabels()).toEqual(["Show in schedule", "Trace", "Impact", "Open in circuit inventory"]);
    act(() => closeLibraryMenu());
    expect(rightClick(port(host, "2"), { shiftKey: true }).defaultPrevented).toBe(false);
    for (const name of ["3", "5"]) {
      expect(port(host, name).tagName).toBe("SPAN");
      expect(rightClick(port(host, name)).defaultPrevented).toBe(false);
    }
  });

  it("traces the cable, and shows it in the schedule without keeping the filter for later", async () => {
    const host = await open();
    rightClick(port(host, "2"));
    choose("Trace");
    expect(host.querySelector<HTMLInputElement>(".cable-trace input")!.value).toBe("LAB-2");
    tab(host, "Rack and panel");
    rightClick(port(host, "2"));
    choose("Show in schedule");
    expect(host.querySelectorAll(".cable-table tbody tr")).toHaveLength(1);
    tab(host, "Rack and panel");
    tab(host, "Cable schedule");
    expect(host.querySelectorAll(".cable-table tbody tr")).toHaveLength(3);
    expect(where).toBe("/tools/cables/edit/Lab.cablemap.json");
    tab(host, "Rack and panel");
    rightClick(port(host, "2"));
    choose("Open in circuit inventory");
    expect(where).toContain("WAN.circuits.json");
  });

  it("has no menu in Present", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(<RackView doc={map()} />));
    expect(host.querySelector("button")).toBeNull();
    expect(rightClick(port(host, "1")).defaultPrevented).toBe(false);
  });
});
