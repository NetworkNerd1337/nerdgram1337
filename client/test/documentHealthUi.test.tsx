/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { api } from "../src/api";
import { CableGrid } from "../src/cable/CableGrid";
import { CheckWarnings } from "../src/components/CheckWarnings";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { useDiagramLintSummary } from "../src/hooks/useDiagramLintSummary";
import { LibraryHealthContext } from "../src/lib/libraryHealth";
import { fileKind } from "../src/lib/valueFindMatches";
import { DiagramCard, ListRow } from "../src/pages/DashboardPage";
import { HealthPage } from "../src/pages/HealthPage";

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
      doctor: vi.fn(async () => ({ ok: true, status: "ok", issues: [], writable: true, caseInsensitive: false })),
      listCableMaps: async () => ({ maps: [] }),
      listCircuitInventories: async () => ({ inventories: [] }),
      listRunbooks: async () => ({ runbooks: [] }),
      listRackElevations: async () => ({ elevations: [] }),
      listIpPlans: async () => ({ plans: [] }),
      listSites: async () => ({ sites: [] }),
      diagramLint: vi.fn(),
      diagramLintSummary: vi.fn(),
    },
  };
});
vi.mock("../src/components/Sidebar", () => ({ Sidebar: () => <aside className="sidebar">Sidebar</aside> }));

const base = { checked: 1, relinted: 0, durationMs: 1, cachedAt: "2026-12-23T00:00:00.000Z", unreadable: [], muted: [] };
const lint = {
  ...base,
  diagrams: [{ path: "Core.mmd", diagnostics: [{ severity: "warning", line: 3, column: 1, message: "Unused class.", ruleId: "unused-class" }] }],
  documents: {
    checked: 4,
    relinted: 0,
    items: [
      { path: "Site/Lab.cablemap.json", kind: "cablemaps", diagnostics: [{ severity: "warning", message: "Cable ID C-1 is on more than one run.", where: "Schedule", target: { cable: "C-1" } }] },
      { path: "Bad.racks.json", kind: "racks", diagnostics: [{ severity: "error", message: "That rack elevation file is not valid JSON.", where: "" }] },
    ],
    unreadable: [{ path: "Locked.circuits.json", code: "EACCES", message: "Locked.circuits.json could not be read." }],
    muted: ["Quiet.ipplan.json"],
  },
};

let root: Root | null = null;
let host: HTMLDivElement;

async function show(node: ReactNode) {
  await act(async () => {
    root = createRoot(host);
    root.render(
      <MemoryRouter>
        <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>{node}</PaletteContext.Provider>
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const button = (name: string) => [...host.querySelectorAll("button")].find((item) => item.textContent === name);

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

describe("Diagram health for tool documents", () => {
  it("lists documents beside diagrams, each finding linked to its row", async () => {
    vi.mocked(api.diagramLint).mockResolvedValue(lint as never);
    await show(<HealthPage />);
    const links = [...host.querySelectorAll<HTMLAnchorElement>("a.health-finding")];
    const cable = links.find((item) => item.textContent?.includes("Cable ID C-1"));
    expect(cable?.getAttribute("href")).toBe("/tools/cables/edit/Site/Lab.cablemap.json?cable=C-1");
    expect(cable?.textContent).toContain("Schedule:");
    expect(cable?.textContent).not.toContain("Line");
    const bad = links.find((item) => item.textContent?.includes("not valid JSON"));
    expect(bad?.getAttribute("href")).toBe("/tools/racks/edit/Bad.racks.json");
    expect(links.some((item) => item.textContent?.includes("Line 3"))).toBe(true);
    expect(host.querySelector(".health-strip")?.textContent).toContain("5");
    expect(host.textContent).toContain("Locked.circuits.json could not be read.");
    expect(host.textContent).toContain("1 file has muted warnings");
    expect(host.textContent).toContain("Cable map · Site/Lab.cablemap.json");
  });

  it("filters by type, and still works with a server that sends no documents", async () => {
    vi.mocked(api.diagramLint).mockResolvedValue(lint as never);
    await show(<HealthPage />);
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Type"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "racks");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect([...host.querySelectorAll("a.health-finding")]).toHaveLength(1);
    act(() => root?.unmount());
    vi.mocked(api.diagramLint).mockResolvedValue({ ...lint, documents: undefined } as never);
    await show(<HealthPage />);
    expect([...host.querySelectorAll("a.health-finding")]).toHaveLength(1);
  });

  it("counts documents in the sidebar number, without muted ones", async () => {
    vi.mocked(api.diagramLintSummary).mockResolvedValue({
      status: "ready",
      checked: 1,
      diagrams: [{ path: "Core.mmd", errors: 0, warnings: 1, parse: false, muted: false }],
      documents: {
        items: [
          { path: "Lab.cablemap.json", errors: 0, warnings: 2, muted: false },
          { path: "Quiet.ipplan.json", errors: 0, warnings: 0, muted: true },
        ],
      },
    } as never);
    function Count() {
      const { attentionCount, health } = useDiagramLintSummary(0);
      return (
        <p>
          {attentionCount} {health.get("Lab.cablemap.json")?.warnings}
        </p>
      );
    }
    await show(<Count />);
    expect(host.textContent).toBe("2 2");
  });

  it("puts the count on a document's card and list row", async () => {
    const health = new Map([["Lab.cablemap.json", { errors: 0, warnings: 3, parse: false, muted: false }]]);
    const noop = () => undefined;
    const shared = { path: "Lab.cablemap.json", name: "Lab", favorite: false, dragging: false, onDragStart: noop, onDragEnd: noop, onDragOver: noop, onDrop: noop, onFavorite: noop, onRename: noop, onMove: noop, onDuplicate: noop, onDelete: noop } as never as Parameters<typeof ListRow>[0];
    await show(
      <LibraryHealthContext.Provider value={health}>
        <DiagramCard {...(shared as object as Parameters<typeof DiagramCard>[0])} previewSvg="<svg></svg>" />
        <ListRow {...shared} />
      </LibraryHealthContext.Provider>,
    );
    expect([...host.querySelectorAll(".diagram-card-health")].map((item) => item.textContent)).toEqual(["3 warnings", "3 warnings"]);
    expect(host.querySelector(".card.is-health-warning")).toBeTruthy();
  });

  it("names the kind from the path", () => {
    expect(["a.mmd", "a.cablemap.json", "a.circuits.json", "a.runbook.json", "a.racks.json", "a.ipplan.json"].map(fileKind)).toEqual(["diagram", "cablemap", "circuits", "runbook", "racks", "ipplan"]);
  });
});

describe("Mute warnings on a tool document", () => {
  function twice(): CableMapDocument {
    return { ...emptyCableMap("Lab"), runs: [{ ...blankRun("a"), label: "C-1" }, { ...blankRun("b"), label: "C-1" }] };
  }

  it("mutes and unmutes through the document", async () => {
    const onChange = vi.fn();
    await show(<CableGrid doc={twice()} onChange={onChange} />);
    expect(host.textContent).toContain("Cable ID C-1 is on more than one run.");
    act(() => button("Mute warnings")!.click());
    const muted = onChange.mock.calls[0]![0] as CableMapDocument;
    expect(muted.warningsMuted).toBe(true);
    act(() => root?.unmount());
    await show(<CableGrid doc={muted} onChange={onChange} />);
    expect(host.textContent).not.toContain("on more than one run");
    expect(host.textContent).toContain("Warnings muted");
    act(() => button("Unmute")!.click());
    expect(onChange.mock.calls[1]![0]).not.toHaveProperty("warningsMuted");
  });

  it("offers no switch where the document cannot change, and nothing when there is nothing to mute", async () => {
    await show(<CableGrid doc={twice()} readOnly onChange={() => undefined} />);
    expect(host.querySelector(".cable-warnings")).toBeTruthy();
    expect(button("Mute warnings")).toBeUndefined();
    act(() => root?.unmount());
    await show(
      <CheckWarnings doc={{}} count={0} onChange={() => undefined}>
        x
      </CheckWarnings>,
    );
    expect(host.querySelector(".cable-warnings")).toBeNull();
  });
});
