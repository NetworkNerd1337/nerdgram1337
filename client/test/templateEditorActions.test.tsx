/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { EditorPage } from "../src/pages/EditorPage";

const readFile = vi.hoisted(() => vi.fn());
const tree = vi.hoisted(() => vi.fn());
const template = vi.hoisted(() => vi.fn());
const templates = vi.hoisted(() => vi.fn());
const acquireLock = vi.hoisted(() => vi.fn());
const heartbeatLock = vi.hoisted(() => vi.fn());
const releaseLock = vi.hoisted(() => vi.fn());
const listExporters = vi.hoisted(() => vi.fn());
const exportAvailable = vi.hoisted(() => vi.fn());
const renderMermaid = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      readFile,
      tree,
      template,
      templates,
      acquireLock,
      heartbeatLock,
      releaseLock,
      listExporters,
      exportAvailable,
      pollLock: vi.fn(),
      writeFile: vi.fn(),
      saveThumbnail: vi.fn(async () => ({})),
      diagramLinks: vi.fn(async () => ({ path: "", linksTo: [], linkedFrom: [] })),
    },
  };
});

vi.mock("../src/lib/exportDiagram", () => ({
  exportDiagram: vi.fn(),
}));

vi.mock("../src/lib/mermaidRender", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/mermaidRender")>();
  return { ...actual, renderMermaid };
});

const source = [
  "---",
  "nerdgram:",
  "  source:",
  "    file: Sites/Campus.csv",
  "    format: csv",
  "    shape: links",
  "    mapping:",
  "      localDevice: Local Device",
  "      localPort: Local Port",
  "      remoteDevice: Remote Device",
  "      remotePort: Remote Port",
  "    direction: LR",
  "    grouping: true",
  "    diagramType: flowchart",
  "---",
  "flowchart LR",
  "  Core --> Atlanta",
  "",
].join("\n");

const lock = {
  path: "WAN.mmd",
  token: "tok",
  sessionId: "session",
  heartbeatAt: "2026-11-29T00:00:00.000Z",
  acquiredAt: "2026-11-29T00:00:00.000Z",
  heartbeatEveryMs: 15000,
  staleAfterMs: 90000,
};

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function menuLabels(): string[] {
  return [...document.querySelectorAll("[role='menuitem']")].map((item) => item.textContent ?? "");
}

async function openMore(): Promise<void> {
  const more = [...document.querySelectorAll("button")].find((button) => button.textContent === "More");
  expect(more).toBeTruthy();
  await act(async () => {
    more?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

async function paletteTitles(query: string): Promise<string[]> {
  let input = document.querySelector<HTMLInputElement>("input[aria-label='Search commands']");
  if (!input) {
    const commands = document.querySelector<HTMLButtonElement>(".commands-button");
    expect(commands).toBeTruthy();
    await act(async () => {
      commands?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    input = document.querySelector<HTMLInputElement>("input[aria-label='Search commands']");
  }
  expect(input).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, query);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
  return [...document.querySelectorAll("[role='option']")].map((item) => item.textContent ?? "");
}

describe("template editor actions", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    sessionStorage.clear();
    readFile.mockReset();
    tree.mockReset();
    template.mockReset();
    templates.mockReset();
    acquireLock.mockReset();
    heartbeatLock.mockReset();
    releaseLock.mockReset();
    listExporters.mockReset();
    exportAvailable.mockReset();
    renderMermaid.mockReset();
    readFile.mockResolvedValue({
      path: "WAN.mmd",
      name: "WAN.mmd",
      content: source,
      mtimeMs: 10,
      size: 20,
      hash: "abc",
    });
    tree.mockResolvedValue({ tree: [] });
    templates.mockResolvedValue({ templates: [] });
    template.mockResolvedValue({
      id: "campus",
      title: "Campus",
      description: "",
      tags: [],
      category: "User created",
      theme: null,
      diagramType: "flowchart",
      cacheKey: "key",
      malformed: false,
      error: null,
      source,
      origin: "user",
    });
    listExporters.mockResolvedValue({ exporters: [] });
    exportAvailable.mockResolvedValue({ hasNetwork: false });
    releaseLock.mockResolvedValue(undefined);
    heartbeatLock.mockResolvedValue(lock);
    acquireLock.mockResolvedValue(lock);
    renderMermaid.mockResolvedValue({ svg: "<svg></svg>", id: "preview" });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
  });

  async function renderAt(path: string, route: string): Promise<void> {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter initialEntries={[path]}>
          <CommandPaletteRoot>
            <Routes>
              <Route path={route} element={<EditorPage />} />
            </Routes>
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();
  }

  it("keeps History and Refresh from data for a normal diagram", async () => {
    await renderAt("/edit/WAN.mmd", "/edit/*");
    expect(document.querySelector("[aria-label='Back to dashboard']")?.getAttribute("href")).toBe("/");
    await openMore();
    const labels = menuLabels();
    expect(labels).toContain("History");
    expect(labels).toContain("Refresh from data");
    expect(labels).toContain("Create as template");

    const history = await paletteTitles("history");
    expect(history.some((title) => title.includes("History"))).toBe(true);
  });

  it("hides History and Refresh from data while editing a user template", async () => {
    await renderAt("/templates/edit/campus", "/templates/edit/:id");
    expect(document.querySelector("[aria-label='Back to templates']")?.getAttribute("href")).toBe("/templates");
    expect(document.body.textContent).toContain("Editing template");
    await openMore();
    const labels = menuLabels();
    expect(labels).not.toContain("History");
    expect(labels).not.toContain("Refresh from data");
    expect(labels).toContain("Diagram info");
    expect(labels).not.toContain("Create as template");

    const history = await paletteTitles("history");
    expect(history.some((title) => title.includes("History"))).toBe(false);
    const refresh = await paletteTitles("refresh");
    expect(refresh.some((title) => title.includes("Refresh diagram from data"))).toBe(false);
  });
});
