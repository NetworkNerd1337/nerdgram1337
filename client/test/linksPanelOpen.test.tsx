/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorPage } from "../src/pages/EditorPage";

const readFile = vi.hoisted(() => vi.fn());
const tree = vi.hoisted(() => vi.fn());
const diagramLinks = vi.hoisted(() => vi.fn());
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
      diagramLinks,
      acquireLock,
      heartbeatLock,
      releaseLock,
      listExporters,
      exportAvailable,
      pollLock: vi.fn(),
      writeFile: vi.fn(),
      saveThumbnail: vi.fn(async () => ({})),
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

vi.mock("../src/components/CommandPalette", () => ({
  CommandsButton: () => <button type="button">Commands</button>,
}));

vi.mock("../src/components/MermaidCodeEditor", () => ({
  MermaidCodeEditor: () => <textarea aria-label="Mermaid source editor" />,
}));

const readable = {
  path: "WAN.mmd",
  name: "WAN.mmd",
  content: "flowchart LR\n  Atlanta[Atlanta]\n",
  mtimeMs: 10,
  size: 20,
  hash: "abc",
};

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("Links panel backlinks", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    sessionStorage.clear();
    readFile.mockReset();
    tree.mockReset();
    diagramLinks.mockReset();
    acquireLock.mockReset();
    heartbeatLock.mockReset();
    releaseLock.mockReset();
    listExporters.mockReset();
    exportAvailable.mockReset();
    renderMermaid.mockReset();
    readFile.mockResolvedValue(readable);
    tree.mockResolvedValue({ tree: [] });
    listExporters.mockResolvedValue({ exporters: [] });
    exportAvailable.mockResolvedValue({ hasNetwork: false });
    releaseLock.mockResolvedValue(undefined);
    heartbeatLock.mockResolvedValue({
      path: "WAN.mmd",
      token: "tok",
      sessionId: "session",
      heartbeatAt: "2026-11-29T00:00:00.000Z",
      acquiredAt: "2026-11-29T00:00:00.000Z",
      heartbeatEveryMs: 15000,
      staleAfterMs: 90000,
    });
    acquireLock.mockResolvedValue({
      path: "WAN.mmd",
      token: "tok",
      sessionId: "session",
      heartbeatAt: "2026-11-29T00:00:00.000Z",
      acquiredAt: "2026-11-29T00:00:00.000Z",
      heartbeatEveryMs: 15000,
      staleAfterMs: 90000,
    });
    diagramLinks.mockResolvedValue({
      path: "WAN.mmd",
      linksTo: [],
      linkedFrom: [{ path: "Campus.mmd", target: "WAN.mmd", line: 4 }],
    });
    renderMermaid.mockResolvedValue({ svg: "<svg></svg>", id: "preview" });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
  });

  it("loads backlinks when Links is opened and Diagram info is closed", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter initialEntries={["/edit/WAN.mmd"]}>
          <Routes>
            <Route path="/edit/*" element={<EditorPage />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();
    expect(diagramLinks).not.toHaveBeenCalled();

    const tools = [...document.querySelectorAll("button")].find((button) => button.textContent === "Diagram tools");
    expect(tools?.hasAttribute("disabled")).toBe(false);
    await act(async () => {
      tools?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const links = document.querySelector("[data-testid='diagram-links']");
    expect(links).toBeTruthy();
    await act(async () => {
      links?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();

    expect(diagramLinks).toHaveBeenCalledWith("WAN.mmd");
    expect(document.querySelector("[aria-label='Links']")?.textContent).toContain("Campus");
    expect(document.querySelector("[aria-label='Backlinks']")?.textContent).toContain("Campus");
  });
});
