/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankRun, emptyCableMap, runId } from "../../server/src/cableMap/model.ts";
import { CABLE_AUTOSAVE_MS, CABLE_AUTOSAVE_PAUSED, cableSaveShouldRetry } from "../src/cable/autosave";
import { CableGrid } from "../src/cable/CableGrid";

const writeCableMap = vi.hoisted(() => vi.fn());
const acquireLock = vi.hoisted(() => vi.fn());

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, body: { error?: string; code?: string } = {}) {
      super(body.error ?? "error");
      this.status = status;
      this.code = body.code ?? "";
    }
  },
  api: {
    linkedIdUsage: vi.fn(async () => ({ path: "", diagrams: [], ids: {} })),
    readCableMap: vi.fn(async () => ({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    })),
    acquireLock,
    heartbeatLock: vi.fn(async () => ({ heartbeatEveryMs: 60_000 })),
    releaseLock: vi.fn(async () => undefined),
    toggleFavorite: vi.fn(),
    trashCableMap: vi.fn(),
    writeCableMap,
    exportCableDiagram: vi.fn(),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
    rename: vi.fn(),
  },
}));

import { ApiError } from "../src/api";
import { CableEditor } from "../src/cable/CableEditor";
import { CommandPaletteRoot } from "../src/components/CommandPalette";

function setValue(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("cable map autosave", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    writeCableMap.mockReset();
    acquireLock.mockReset();
    vi.useRealTimers();
  });

  async function renderEditor(filePath = "Sites/Lab.cablemap.json", draft = null as ReturnType<typeof emptyCableMap> | null) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const dirty: boolean[] = [];
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <CableEditor filePath={filePath} draft={draft} onSaved={() => undefined} onDirty={(value) => dirty.push(value)} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    return { host, dirty };
  }

  async function addRow(host: HTMLElement) {
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add row");
    if (!(add instanceof HTMLButtonElement)) throw new Error("missing add row");
    await act(async () => {
      add.click();
    });
  }

  it("coalesces edits into one save after the diagram delay", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "next", mtimeMs: 1 });
    const { host, dirty } = await renderEditor();
    expect(host.querySelector(".status-pill")).toBeNull();
    expect(host.textContent).not.toContain("Saved to disk");
    await addRow(host);
    await addRow(host);
    expect(host.textContent).toContain("Saving…");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS - 1);
    });
    expect(writeCableMap).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(writeCableMap).toHaveBeenCalledTimes(1);
    expect(writeCableMap.mock.calls[0]?.[0]).toBe("Sites/Lab.cablemap.json");
    expect(writeCableMap.mock.calls[0]?.[2]).toMatchObject({ expectedHash: "abc", lockToken: "tok" });
    expect(host.textContent).toContain("Saved to disk");
    expect(dirty.at(-1)).toBe(false);
  });

  it("treats uncommitted schedule text as dirty and saves it on page hide", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "next", mtimeMs: 1 });
    const doc = emptyCableMap("Lab");
    const run = blankRun(runId(0));
    run.label = "C-1";
    doc.runs = [run];
    const { api } = await import("../src/api");
    vi.mocked(api.readCableMap).mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "abc", document: doc });
    const { host, dirty } = await renderEditor();
    const cell = host.querySelector<HTMLInputElement>("input[aria-label^='Cable ID']");
    if (!cell) throw new Error("missing cell");
    await act(async () => {
      setValue(cell, "C-9");
    });
    expect(dirty.at(-1)).toBe(true);
    expect(document.body.dataset.unsaved).toBe("true");
    expect(writeCableMap).not.toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
      await Promise.resolve();
    });
    expect(writeCableMap).toHaveBeenCalled();
    expect(JSON.stringify(writeCableMap.mock.calls.at(-1)?.[1])).toContain("C-9");
    expect(host.textContent).not.toContain("Leave this cable map?");
  });

  it("keeps later keystrokes when autosave runs while the cell is focused", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "next", mtimeMs: 1 });
    const doc = emptyCableMap("Lab");
    const run = blankRun(runId(0));
    run.label = "IDF1";
    doc.runs = [run];
    const { api } = await import("../src/api");
    vi.mocked(api.readCableMap).mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "abc", document: doc });
    const { host } = await renderEditor();
    const cell = host.querySelector<HTMLInputElement>("input[aria-label^='Cable ID']");
    if (!cell) throw new Error("missing cell");
    await act(async () => {
      cell.focus();
      setValue(cell, "IDF1X");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(writeCableMap).toHaveBeenCalled();
    expect(document.activeElement).toBe(cell);
    expect(cell.value).toBe("IDF1X");
    await act(async () => {
      setValue(cell, "IDF1XYZ");
    });
    expect(host.querySelector<HTMLInputElement>("input[aria-label^='Cable ID']")?.value).toBe("IDF1XYZ");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(JSON.stringify(writeCableMap.mock.calls.at(-1)?.[1])).toContain("IDF1XYZ");
  });

  it("clears the unsaved flag after blur once the flush has saved", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "next", mtimeMs: 1 });
    const doc = emptyCableMap("Lab");
    const run = blankRun(runId(0));
    run.label = "IDF1";
    doc.runs = [run];
    const { api } = await import("../src/api");
    vi.mocked(api.readCableMap).mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "abc", document: doc });
    const { flushCableLeave } = await import("../src/lib/cableLeave");
    const { host, dirty } = await renderEditor();
    const cell = host.querySelector<HTMLInputElement>("input[aria-label^='Cable ID']");
    if (!cell) throw new Error("missing cell");
    await act(async () => {
      setValue(cell, "IDF1X");
      cell.blur();
    });
    let clean = false;
    await act(async () => {
      clean = await flushCableLeave();
    });
    expect(clean).toBe(true);
    expect(dirty.at(-1)).toBe(false);
    expect(JSON.stringify(writeCableMap.mock.calls.at(-1)?.[1])).toContain("IDF1X");
  });

  it("autosaves from the first edit, with no Save button or Not saved yet hint", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    const { host } = await renderEditor("Draft.cablemap.json", emptyCableMap("Draft"));
    await addRow(host);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS * 2);
    });
    expect(writeCableMap).toHaveBeenCalled();
    const saveButtons = [...host.querySelectorAll("button")].filter((b) => b.textContent === "Save");
    expect(saveButtons).toHaveLength(0);
    expect(host.textContent).not.toContain("Not saved yet");
    expect(host.querySelector(".breadcrumb-current")?.textContent).toBe("Lab");
  });

  it("stops autosave when the lock is lost and pauses on a disk conflict", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockRejectedValueOnce(new ApiError(423, { error: "held", code: "locked" }));
    const { host } = await renderEditor();
    await addRow(host);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(host.textContent).toContain("held");
    expect(host.textContent).not.toContain("You can look, and changes are not saved.");
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add row");
    expect(add).toBeTruthy();
    expect((add as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(writeCableMap).toHaveBeenCalledTimes(1);

    writeCableMap.mockReset();
    writeCableMap.mockRejectedValueOnce(new ApiError(409, { error: "changed", code: "conflict" }));
    acquireLock.mockResolvedValue({ token: "tok-2", sessionId: "tab", heartbeatEveryMs: 60_000 });
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    const again = await renderEditor();
    await addRow(again.host);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(again.host.textContent).toContain(CABLE_AUTOSAVE_PAUSED);
    expect(again.host.textContent).toContain("Overwrite");
    await addRow(again.host);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(writeCableMap).toHaveBeenCalledTimes(1);
    expect(cableSaveShouldRetry(null)).toBe(true);
    expect(cableSaveShouldRetry(503)).toBe(true);
    expect(cableSaveShouldRetry(409)).toBe(false);
    expect(cableSaveShouldRetry(423)).toBe(false);
  });

  it("flushes on page hide without waiting out the debounce", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "next", mtimeMs: 1 });
    const { host } = await renderEditor();
    await addRow(host);
    expect(writeCableMap).not.toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
      await Promise.resolve();
    });
    expect(writeCableMap).toHaveBeenCalledTimes(1);
  });

  it("does not ask to leave when the focused cell already matches the saved file", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    writeCableMap.mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "next", mtimeMs: 1 });
    const doc = emptyCableMap("Lab");
    const run = blankRun(runId(0));
    run.label = "C-1";
    doc.runs = [run];
    const { api } = await import("../src/api");
    vi.mocked(api.readCableMap).mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "abc", document: doc });
    const { host } = await renderEditor();
    const cell = host.querySelector<HTMLInputElement>("input[aria-label^='Cable ID']");
    if (!cell) throw new Error("missing cell");
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await act(async () => {
      cell.focus();
      setValue(cell, "C-1");
    });
    expect(leave()).toBe(false);
    await act(async () => {
      setValue(cell, "C-9");
    });
    expect(leave()).toBe(true);
    await act(async () => {
      cell.blur();
      await vi.advanceTimersByTimeAsync(CABLE_AUTOSAVE_MS);
    });
    expect(leave()).toBe(false);
  });

  it("commits a schedule cell on blur or Enter, not on each keystroke", async () => {
    const doc = emptyCableMap("Grid");
    const run = blankRun(runId(0));
    run.label = "C-1";
    run.source = { ...run.source, panel: "PP1", port: "1" };
    doc.runs = [run];
    const onChange = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<MemoryRouter><CableGrid doc={doc} onChange={onChange} /></MemoryRouter>);
    });
    const cell = host.querySelector<HTMLInputElement>("input[aria-label='Cable ID for C-1']");
    if (!cell) throw new Error("missing cell");
    await act(async () => {
      cell.focus();
      setValue(cell, "C-2");
    });
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => {
      cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].runs[0].label).toBe("C-2");
  });
});
