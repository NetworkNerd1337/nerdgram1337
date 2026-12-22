/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

const acquireLock = vi.hoisted(() => vi.fn());
const heartbeatLock = vi.hoisted(() => vi.fn());
const releaseLock = vi.hoisted(() => vi.fn());
const takeoverLock = vi.hoisted(() => vi.fn());

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code = "locked";
    constructor(status: number, body: { error?: string } = {}) {
      super(typeof body.error === "string" ? body.error : `Request failed (${status})`);
      this.status = status;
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
    heartbeatLock,
    releaseLock,
    takeoverLock,
    toggleFavorite: vi.fn(),
    trashCableMap: vi.fn(),
    writeCableMap: vi.fn(),
    exportCableDiagram: vi.fn(),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
    rename: vi.fn(),
  },
}));

import { ApiError } from "../src/api";
import { CableEditor } from "../src/cable/CableEditor";
import { readStoredLock } from "../src/lib/editorSession";
import { CommandPaletteRoot } from "../src/components/CommandPalette";

describe("cable map lock", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    acquireLock.mockReset();
    heartbeatLock.mockReset();
    releaseLock.mockReset();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function renderEditor() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <CableEditor filePath="Sites/Lab.cablemap.json" draft={null} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    return host;
  }

  it("asks for a lock on the cable map path", async () => {
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    releaseLock.mockResolvedValue(undefined);
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <CableEditor filePath="Sites/Lab.cablemap.json" draft={null} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(acquireLock).toHaveBeenCalledWith("Sites/Lab.cablemap.json", expect.any(String));
    expect(host.textContent).not.toContain("Only .mmd diagram files are supported");
    expect(host.textContent).not.toContain("You have this cable map open.");
  });

  it("shows the other-holder banner when the lock is refused", async () => {
    const refused = new ApiError(423, { error: "Lab is open on Engineer B. Try again when it's closed." });
    acquireLock.mockRejectedValue(refused);
    const host = await renderEditor();
    expect(acquireLock).toHaveBeenCalled();
    expect(host.textContent).toContain("Lab is open on Engineer B. Try again when it's closed.");
    expect(host.textContent).not.toContain("You can look, and changes are not saved.");
    expect(host.textContent).not.toContain("You have this cable map open.");
  });

  it("stays quiet and keeps Save when a heartbeat fails for another reason", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 1000 });
    releaseLock.mockResolvedValue(undefined);
    heartbeatLock.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ heartbeatEveryMs: 1000 });
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = await renderEditor();
    expect(host.textContent).not.toContain("You have this cable map open.");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(host.textContent).not.toContain("Another window took over this cable map. Autosave has stopped.");
    expect(host.querySelector(".status-pill")).toBeNull();
    expect(host.textContent).not.toContain("Read-only");
    const calls = heartbeatLock.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(heartbeatLock.mock.calls.length).toBeGreaterThan(calls);
    expect(host.textContent).not.toContain("Another window took over this cable map. Autosave has stopped.");
    expect(host.textContent).not.toContain("You have this cable map open.");
  });

  it("a 423 heartbeat is read-only and stops polling", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 1000 });
    releaseLock.mockResolvedValue(undefined);
    heartbeatLock.mockRejectedValue(new ApiError(423, { error: "Lab is open on Engineer B. Try again when it's closed." }));
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = await renderEditor();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    const note = host.querySelector("[data-testid='editor-lock-banner']");
    expect(note?.getAttribute("aria-live")).toBe("polite");
    expect(note?.textContent).toContain("Lab is open on Engineer B. Try again when it's closed.");
    expect(note?.textContent).not.toContain("You can look, and changes are not saved.");
    expect(host.textContent).not.toContain("Another window took over this cable map. Autosave has stopped.");
    expect(host.querySelector(".status-pill")?.textContent).toBe("Read-only");
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add row");
    expect((add as HTMLButtonElement | undefined)?.disabled).toBe(true);
    const calls = heartbeatLock.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(heartbeatLock.mock.calls.length).toBe(calls);
  });

  it("drops the stored lock on reload so the next open does not heartbeat a released token", async () => {
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    heartbeatLock.mockRejectedValue(new ApiError(423, { error: "The editor lock is no longer held by this window." }));
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    await renderEditor();
    expect(readStoredLock("Sites/Lab.cablemap.json")?.token).toBe("tok");
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(readStoredLock("Sites/Lab.cablemap.json")).toBeNull();
    act(() => root?.unmount());
    root = null;
    heartbeatLock.mockClear();
    acquireLock.mockClear();
    await renderEditor();
    expect(heartbeatLock).not.toHaveBeenCalled();
    expect(acquireLock).toHaveBeenCalled();
  });

  it("does not heartbeat a lock this window already released when the editor opens again", async () => {
    vi.useFakeTimers();
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    await renderEditor();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(readStoredLock("Sites/Lab.cablemap.json")?.token).toBe("tok");
    act(() => root?.unmount());
    root = null;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(readStoredLock("Sites/Lab.cablemap.json")).toBeNull();
    heartbeatLock.mockClear();
    acquireLock.mockClear();
    await renderEditor();
    expect(heartbeatLock).not.toHaveBeenCalled();
    expect(acquireLock).toHaveBeenCalledWith("Sites/Lab.cablemap.json", expect.any(String));
  });

  it("refreshes a lock it took over, and releases it when the page closes", async () => {
    vi.useFakeTimers();
    acquireLock.mockRejectedValue(new ApiError(423, { error: "Lab is open on Engineer B. Try again when it's closed." }));
    takeoverLock.mockImplementation(async (_path: string, sessionId: string) => ({ token: "taken", sessionId, heartbeatEveryMs: 1000 }));
    heartbeatLock.mockResolvedValue({ token: "taken", heartbeatEveryMs: 1000 });
    const beacon = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = await renderEditor();
    const press = async (within: ParentNode) => {
      const button = [...within.querySelectorAll("button")].filter((item) => item.textContent?.trim() === "Take over editing").at(-1);
      await act(async () => button!.click());
    };
    await press(host);
    await press(document.querySelector("[role='dialog'], dialog")!);
    expect(takeoverLock).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(beacon).not.toHaveBeenCalled();
    heartbeatLock.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(heartbeatLock).toHaveBeenCalledTimes(2);
    expect(heartbeatLock).toHaveBeenCalledWith("Sites/Lab.cablemap.json", "taken");

    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await (beacon.mock.calls[0]![1] as Blob).text())).toEqual({ path: "Sites/Lab.cablemap.json", token: "taken" });
  });
});
