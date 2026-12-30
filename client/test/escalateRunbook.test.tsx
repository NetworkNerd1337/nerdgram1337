/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../src/api";
import { HistoryDialog } from "../src/components/HistoryDialog";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { RunbookNewPage, type RunbookNewState } from "../src/pages/RunbookNewPage";
import { diagramDiffRunbook } from "../src/lib/diffRunbook";
import { toolDiffRunbook } from "../src/lib/toolDiffRunbook";
import type { RunbookDocument } from "../../server/src/runbooks/model.ts";
import { diffCircuitText } from "../../server/src/circuits/diff.ts";
import { blankCircuit, emptyCircuitInventory } from "../../server/src/circuits/model.ts";

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      history: vi.fn(),
      historyDiff: vi.fn(),
      historyRevision: vi.fn(),
      saveBaseline: vi.fn(),
      restoreRevision: vi.fn(),
      tree: vi.fn(async () => ({ tree: [{ type: "folder", name: "Sites", path: "Sites", children: [] }] })),
      bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
      setBookmarks: vi.fn(async (value: unknown) => value),
      listCableMaps: vi.fn(async () => ({ maps: [] })),
      listCircuitInventories: vi.fn(async () => ({ inventories: [] })),
      listRunbooks: vi.fn(async () => ({ runbooks: [] })),
      listRackElevations: vi.fn(async () => ({ elevations: [] })),
      listIpPlans: async () => ({ plans: [] }),
      listSites: async () => ({ sites: [] }),
      runbookTemplates: vi.fn(async () => ({ templates: [] })),
      writeRunbook: vi.fn(async (path: string) => ({ path, hash: "h1", mtimeMs: 0 })),
      templates: vi.fn(async () => ({ templates: [] })),
      syncStatus: vi.fn(async () => {
        throw new Error("offline");
      }),
      stylePresets: vi.fn(async () => ({ version: 1, defaultId: null, presets: [] })),
    },
  };
});

vi.mock("../src/lib/exportDiagram", () => ({ exportDiagram: vi.fn() }));
vi.mock("../src/lib/mermaidRender", () => ({
  renderMermaid: async () => ({ id: "mock", svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>` }),
}));

const revision = {
  id: "rev-1",
  createdAt: "2026-11-14T12:00:00.000Z",
  mtimeMs: 1,
  size: 20,
  hash: "abc",
  name: "Pre-change",
  note: "",
  namedAt: "2026-11-14T12:00:00.000Z",
};

function comparison(fromSource: string, toSource: string) {
  return {
    path: "Sites/Core.mmd",
    semantic: true,
    diagramType: "flowchart",
    note: null,
    from: { ref: "rev-1", id: "rev-1", name: "Pre-change", label: "Pre-change", createdAt: revision.createdAt },
    to: { ref: "current", id: null, name: null, label: "Current", createdAt: "2026-11-21T15:00:00.000Z" },
    text: {
      unified: "",
      rows:
        fromSource === toSource
          ? [{ kind: "same" as const, left: "flowchart LR", right: "flowchart LR", leftLine: 1, rightLine: 1 }]
          : [{ kind: "add" as const, left: null, right: "  core1 --> dist3", leftLine: null, rightLine: 2 }],
    },
    frontMatter: [],
    nodes: { added: fromSource === toSource ? [] : [{ id: "dist3", label: "Dist 3" }], removed: [], changed: [] },
    edges: { added: [], removed: [], changed: [] },
    clicks: { added: [], removed: [], changed: [] },
    subgraphs: { added: [], removed: [], changed: [] },
    summary: fromSource === toSource ? ["No changes."] : ["Added node dist3."],
    counts: {
      nodesAdded: fromSource === toSource ? 0 : 1,
      nodesRemoved: 0,
      nodesChanged: 0,
      edgesAdded: 0,
      edgesRemoved: 0,
      edgesChanged: 0,
      clicksAdded: 0,
      clicksRemoved: 0,
      clicksChanged: 0,
      frontMatter: 0,
    },
    markdown: "",
    visualSource: "flowchart LR\n  core1\n",
    fromSource,
    toSource,
  };
}

const updates = {
  status: null,
  versionInfo: null,
  updateError: null,
  job: null,
  busy: false,
  checking: false,
  checkFeedback: null,
  notice: null,
  panel: null,
  actionError: null,
  openAbout: () => undefined,
  closePanel: () => undefined,
  checkNow: async () => undefined,
  later: async () => undefined,
  skip: async () => undefined,
  clearSkipped: async () => undefined,
  setAutomatic: async () => undefined,
  setPrerelease: async () => undefined,
  openNotes: () => undefined,
  openUpgrade: () => undefined,
  startApply: async () => undefined,
  reload: () => undefined,
  dismissNotice: () => undefined,
} as UpdateContextValue;

let root: Root | null = null;

function mount(): HTMLDivElement {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  return host;
}

async function settle() {
  for (let index = 0; index < 3; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function button(label: string, scope: ParentNode = document): HTMLButtonElement | undefined {
  return [...scope.querySelectorAll("button")].find((item) => item.textContent === label);
}

async function openCompare(
  subject?: "diagram" | "cable map" | "circuit inventory" | "change runbook",
  onEscalate?: (runbook: RunbookDocument) => void,
  path = "Sites/Core.mmd",
) {
  const host = mount();
  await act(async () => {
    root?.render(
      <HistoryDialog
        path={path}
        lockToken={null}
        canRestore
        subject={subject}
        onClose={() => undefined}
        onRestored={() => undefined}
        onEscalate={onEscalate}
      />,
    );
  });
  await settle();
  await act(async () => {
    button("Compare", host)?.click();
  });
  await settle();
  return host;
}

beforeEach(() => {
  vi.mocked(api.history).mockResolvedValue({
    path: "Sites/Core.mmd",
    retention: 20,
    baselineCap: 20,
    baselineCount: 1,
    revisions: [revision],
  } as never);
  vi.mocked(api.writeRunbook).mockClear();
  vi.mocked(api.writeRunbook).mockImplementation(async (path: string) => ({ path, hash: "h1", mtimeMs: 0 }) as never);
  vi.mocked(api.saveBaseline).mockClear();
  vi.mocked(api.restoreRevision).mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("escalate a diagram comparison to a change runbook", () => {
  it("offers Escalate to change runbook when the versions differ", async () => {
    vi.mocked(api.historyDiff).mockResolvedValue(comparison("flowchart LR\n", "flowchart LR\n  core1 --> dist3\n") as never);
    const onEscalate = vi.fn();
    const host = await openCompare("diagram", onEscalate);
    const actions = [...host.querySelectorAll(".diff-footer .modal-actions button")].map((item) => item.textContent);
    expect(actions).toEqual(["Escalate to change runbook", "Back to history", "Close"]);
    const escalate = button("Escalate to change runbook", host);
    expect(escalate?.className).toBe("btn btn-primary");
    await act(async () => {
      escalate?.click();
    });
    expect(onEscalate).toHaveBeenCalledTimes(1);
    const runbook = onEscalate.mock.calls[0]?.[0] as RunbookDocument;
    expect(runbook.name).toBe("Core change");
    expect(runbook.fields.shortDescription).toBe("Update Core");
    expect(runbook.fields.configurationItems).toBe("Dist 3 (dist3)");
    expect(runbook.fields.description).toContain("Compared Pre-change, ");
    expect(runbook.steps.map((step) => step.phase)).toEqual(["Implementation", "Validation", "Rollback"]);
    // The comparison never writes the diagram or its history.
    expect(api.saveBaseline).not.toHaveBeenCalled();
    expect(api.restoreRevision).not.toHaveBeenCalled();
    expect(api.writeRunbook).not.toHaveBeenCalled();
  });

  it("hides the button when the versions are the same", async () => {
    vi.mocked(api.historyDiff).mockResolvedValue(comparison("flowchart LR\n", "flowchart LR\n") as never);
    const host = await openCompare("diagram", vi.fn());
    expect(host.textContent).toContain("No changes.");
    expect(button("Escalate to change runbook", host)).toBeUndefined();
  });

  it("is not offered for change runbook history or without a handler", async () => {
    vi.mocked(api.historyDiff).mockResolvedValue(comparison("flowchart LR\n", "flowchart LR\n  core1 --> dist3\n") as never);
    const runbookHistory = await openCompare("change runbook", vi.fn());
    expect(button("Escalate to change runbook", runbookHistory)).toBeUndefined();
    const noHandler = await openCompare("diagram", undefined);
    expect(button("Escalate to change runbook", noHandler)).toBeUndefined();
  });
});

function toolComparison(fromSource: string, toSource: string) {
  const diff = diffCircuitText(fromSource, toSource);
  return {
    ...diff,
    path: "Sites/WAN.circuits.json",
    from: { ref: "rev-1", id: "rev-1", name: "Pre-change", label: "Pre-change", createdAt: revision.createdAt },
    to: { ref: "current", id: null, name: null, label: "Current", createdAt: "2026-11-21T15:00:00.000Z" },
  };
}

describe("escalate a tool comparison to a change runbook", () => {
  const base = emptyCircuitInventory("WAN");
  const before = JSON.stringify({ ...base, circuits: [{ ...blankCircuit("c1"), circuitId: "WAN-100", bandwidth: "100M" }] });
  const after = JSON.stringify({ ...base, circuits: [{ ...blankCircuit("c1"), circuitId: "WAN-100", bandwidth: "1G" }] });

  it("offers Escalate to change runbook in circuit inventory history", async () => {
    vi.mocked(api.historyDiff).mockResolvedValue(toolComparison(before, after) as never);
    const onEscalate = vi.fn();
    const host = await openCompare("circuit inventory", onEscalate, "Sites/WAN.circuits.json");
    const actions = [...host.querySelectorAll(".diff-footer .modal-actions button")].map((item) => item.textContent);
    expect(actions).toEqual(["Escalate to change runbook", "Back to history", "Close"]);
    await act(async () => {
      button("Escalate to change runbook", host)?.click();
    });
    expect(onEscalate).toHaveBeenCalledTimes(1);
    const runbook = onEscalate.mock.calls[0]?.[0] as RunbookDocument;
    expect(runbook.name).toBe("WAN change");
    expect(runbook.fields.configurationItems).toBe("WAN-100");
    expect(runbook.steps.map((step) => `${step.phase}: ${step.task}`)).toEqual([
      "Implementation: Change circuit WAN-100",
      "Validation: Check the circuit inventory shows the change",
      "Rollback: Restore the previous circuit inventory version",
    ]);
    expect(api.saveBaseline).not.toHaveBeenCalled();
    expect(api.restoreRevision).not.toHaveBeenCalled();
    expect(api.writeRunbook).not.toHaveBeenCalled();
  });

  it("hides the button when the tool versions are the same", async () => {
    vi.mocked(api.historyDiff).mockResolvedValue(toolComparison(before, before) as never);
    const host = await openCompare("circuit inventory", vi.fn(), "Sites/WAN.circuits.json");
    expect(host.querySelector(".diff-summary")).not.toBeNull();
    expect(button("Escalate to change runbook", host)).toBeUndefined();
  });
});

function Where() {
  const location = useLocation();
  return <div id="where">{location.pathname}</div>;
}

async function openNewPage(state: RunbookNewState) {
  mount();
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[{ pathname: "/tools/runbooks/new", state }]}>
        <UpdateContext.Provider value={updates}>
          <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
            <Where />
            <Routes>
              <Route path="/tools/runbooks/new" element={<RunbookNewPage />} />
              <Route path="*" element={<p>elsewhere</p>} />
            </Routes>
          </PaletteContext.Provider>
        </UpdateContext.Provider>
      </MemoryRouter>,
    );
  });
  await settle();
}

describe("save an escalated change runbook", () => {
  const draft = () =>
    diagramDiffRunbook(comparison("flowchart LR\n", "flowchart LR\n  core1 --> dist3\n"), (endpoint) => endpoint.label);

  it("opens the standard New change runbook dialog in the diagram's folder", async () => {
    await openNewPage({ runbook: draft(), folder: "Sites", escalatedFrom: "Sites/Core.mmd" });
    const dialog = document.querySelector("[role='dialog']");
    expect(dialog?.querySelector("h3, h2")?.textContent).toBe("New change runbook");
    expect(document.body.textContent).toContain("It starts from the difference between two versions of Core, with 3 steps. The diagram is not changed.");
    const name = document.getElementById("runbook-new-name") as HTMLInputElement;
    expect(name.value).toBe("Core change");
    expect(button("Cancel", dialog ?? document)).toBeTruthy();

    await act(async () => {
      button("Create", dialog ?? document)?.click();
    });
    await settle();
    expect(api.writeRunbook).toHaveBeenCalledTimes(1);
    const [target, written] = vi.mocked(api.writeRunbook).mock.calls[0] ?? [];
    expect(target).toBe("Sites/Core change.runbook.json");
    expect((written as RunbookDocument).fields.shortDescription).toBe("Update Core");
    expect((written as RunbookDocument).steps).toHaveLength(3);
    expect(document.getElementById("where")?.textContent).toBe("/tools/runbooks/edit/Sites/Core change.runbook.json");
  });

  it("names the tool document it came from", async () => {
    const base = emptyCircuitInventory("WAN");
    const before = JSON.stringify({ ...base, circuits: [{ ...blankCircuit("c1"), circuitId: "WAN-100" }] });
    const after = JSON.stringify({ ...base, circuits: [] });
    const runbook = toolDiffRunbook("circuit inventory", toolComparison(before, after), (endpoint) => endpoint.label);
    await openNewPage({ runbook, folder: "Sites", escalatedFrom: "Sites/WAN.circuits.json" });
    expect(document.body.textContent).toContain(
      "It starts from the difference between two versions of WAN, with 3 steps. The circuit inventory is not changed.",
    );
    expect((document.getElementById("runbook-new-name") as HTMLInputElement).value).toBe("WAN change");
  });

  it("picks a free name and reports a clash in the dialog", async () => {
    vi.mocked(api.listRunbooks).mockResolvedValueOnce({
      runbooks: [{ path: "Sites/Core change.runbook.json", name: "Core change" }],
    } as never);
    await openNewPage({ runbook: draft(), folder: "Sites", escalatedFrom: "Sites/Core.mmd" });
    const name = document.getElementById("runbook-new-name") as HTMLInputElement;
    expect(name.value).toBe("Core change 2");

    vi.mocked(api.writeRunbook).mockRejectedValueOnce(new ApiError(409, { error: "exists", code: "exists" }));
    await act(async () => {
      button("Create")?.click();
    });
    await settle();
    expect(document.querySelector("[role='alert']")?.textContent).toBe(
      "A change runbook with that name already exists in this folder. Choose another name.",
    );
    expect(document.getElementById("where")?.textContent).toBe("/tools/runbooks/new");
  });
});
