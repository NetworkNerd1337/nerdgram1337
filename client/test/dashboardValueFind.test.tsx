/**
 * @vitest-environment happy-dom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { DashboardPage } from "../src/pages/DashboardPage";
import type { UpdateStatus } from "../src/types";

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const trash = vi.hoisted(() => vi.fn());
const diagramMeta = vi.hoisted(() => vi.fn());
const tags = vi.hoisted(() => vi.fn());
const diagramLintSummary = vi.hoisted(() => vi.fn());
const thumbnail = vi.hoisted(() => vi.fn());
const readFile = vi.hoisted(() => vi.fn());
const listCableMaps = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => vi.fn());
const findValue = vi.hoisted(() => vi.fn());
const listIpPlans = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree,
      bookmarks,
      trash,
      diagramMeta,
      tags,
      diagramLintSummary,
      thumbnail,
      readFile,
      listCableMaps,
      listCircuitInventories: async () => ({ inventories: [] }),
      listRunbooks: async () => ({ runbooks: [] }),
      listRackElevations: async () => ({ elevations: [] }),
      listIpPlans,
      search,
      findValue,
    },
  };
});

vi.mock("../src/lib/mermaidRender", () => ({
  renderMermaid: vi.fn(async () => ({ svg: "<svg></svg>", id: "ok" })),
}));

const updateStatus: UpdateStatus = {
  enabled: false,
  automatic: false,
  includePrerelease: false,
  installKind: "git",
  currentVersion: "3.5.10",
  codename: "Horizon",
  commit: null,
  phase: "disabled",
  updateAvailable: false,
  skipped: false,
  dismissed: false,
  skippedVersions: [],
  latest: null,
  checkedAt: null,
  error: null,
  canApply: false,
  matchesLatest: true,
  docker: null,
};

const updates: UpdateContextValue = {
  status: updateStatus,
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
};

function plan(name: string) {
  return {
    path: `Sites/${name}.ipplan.json`,
    name,
    mtimeMs: 1,
    subnets: 2,
    vlans: 1,
    site: "",
    owner: "",
    subnetNames: ["Users"],
    vlanNames: ["USERS"],
    tags: [],
  };
}

const CAMPUS_FOUND = {
  query: "10.20.30.7",
  as: "address",
  truncated: false,
  documents: [
    {
      kind: "ipplan",
      path: "Sites/Campus.ipplan.json",
      name: "Campus",
      more: 0,
      matches: [
        { where: "Subnet 10.20.30.0/24", field: "Prefix", value: "10.20.30.0/24", relation: "contains" },
        { where: "Host 10.20.30.7", field: "Address", value: "10.20.30.7", relation: "equal" },
      ],
    },
    {
      kind: "cablemap",
      path: "Core.cablemap.json",
      name: "Core",
      more: 0,
      matches: [{ where: "Cable C-12", field: "Notes", value: "to 10.20.30.7", relation: "equal", target: { cable: "C-12" } }],
    },
  ],
};

describe("dashboard value search", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    tree.mockResolvedValue({ tree: [] });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "A00.mmd", cacheKey: "k", mtimeMs: 1 });
    readFile.mockResolvedValue({ path: "A00.mmd", content: "flowchart LR\n", mtimeMs: 1, hash: "abc" });
    listCableMaps.mockResolvedValue({
      maps: [{ path: "Core.cablemap.json", name: "Core", mtimeMs: 1, runs: 1, labels: ["C-12"], tags: [] }],
    });
    listIpPlans.mockResolvedValue({ plans: [plan("Campus"), plan("Branch")] });
    search.mockResolvedValue({ query: "", truncated: false, hits: [], total: 0, nextCursor: null });
    findValue.mockResolvedValue(CAMPUS_FOUND);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <DashboardPage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
  }

  async function flush() {
    for (let i = 0; i < 8; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  }

  async function type(value: string) {
    const input = document.querySelector<HTMLInputElement>("[aria-label='Search']");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await flush();
  }

  it("lists tool documents whose fields hold the value, with where it is and a deep link", async () => {
    render();
    await flush();
    await type("10.20.30.7");
    expect(findValue).toHaveBeenCalledWith(
      "10.20.30.7",
      expect.objectContaining({ kinds: ["cablemap", "circuits", "runbook", "racks", "ipplan"] }),
    );
    const plans = document.getElementById("dashboard-ipplans-search");
    expect(plans?.textContent).toContain("Campus");
    expect(plans?.textContent).not.toContain("Branch");
    expect(plans?.querySelector(".match-chip")?.textContent).toBe("Subnet 10.20.30.0/24 · Prefix (+1 more)");
    expect(plans?.querySelector(".search-snippet")?.textContent).toContain("10.20.30.0/24");
    const cables = document.getElementById("dashboard-cables-search");
    expect(cables?.querySelector(".match-chip")?.textContent).toBe("Cable C-12 · Notes");
    expect(cables?.querySelector(".search-snippet mark")?.textContent).toBe("10.20.30.7");
    const open = cables?.querySelector<HTMLAnchorElement>("a.card-thumb-open");
    expect(open?.getAttribute("href")).toBe("/tools/cables/edit/Core.cablemap.json?cable=C-12");
  });

  it("shows where a circuit ID is and links the run, even when the map also matches on its fiber labels", async () => {
    listCableMaps.mockResolvedValue({
      maps: [{ path: "Core.cablemap.json", name: "Core", mtimeMs: 1, runs: 1, labels: ["C-12"], fiber: ["CKT-1001"], tags: [] }],
    });
    findValue.mockResolvedValue({
      query: "CKT-1001",
      as: "text",
      truncated: false,
      documents: [
        {
          kind: "cablemap",
          path: "Core.cablemap.json",
          name: "Core",
          more: 0,
          matches: [{ where: "Cable C-12", field: "Circuit", value: "CKT-1001", relation: "equal", target: { cable: "C-12" } }],
        },
      ],
    });
    render();
    await flush();
    await type("CKT-1001");
    const cables = document.getElementById("dashboard-cables-search");
    expect(cables?.querySelector(".match-chip")?.textContent).toBe("Cable C-12 · Circuit");
    expect(cables?.querySelector<HTMLAnchorElement>("a.card-thumb-open")?.getAttribute("href")).toBe(
      "/tools/cables/edit/Core.cablemap.json?cable=C-12",
    );
  });

  it("asks for no value matches with Names only on", async () => {
    render();
    await flush();
    const namesOnly = [...document.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find((box) =>
      box.closest("label")?.textContent?.includes("Names only"),
    );
    expect(namesOnly).toBeTruthy();
    act(() => namesOnly?.click());
    await type("10.20.30.7");
    expect(findValue).not.toHaveBeenCalled();
    expect(document.getElementById("dashboard-ipplans-search")).toBeNull();
  });

  it("keeps the name matches when the value search fails", async () => {
    findValue.mockRejectedValue(new Error("offline"));
    render();
    await flush();
    await type("Branch");
    expect(document.getElementById("dashboard-ipplans-search")?.textContent).toContain("Branch");
    expect(document.body.textContent).not.toContain("offline");
  });
});
