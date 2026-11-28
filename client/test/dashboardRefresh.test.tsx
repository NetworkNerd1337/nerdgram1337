/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDashboardAutoRefresh } from "../src/hooks/useDashboardAutoRefresh";
import {
  backoffMs,
  readRefreshChoice,
  refreshDecision,
  refreshIntervalMs,
  thumbnailNeedsFetch,
  viewAfterRefresh,
  writeStoredChoice,
  DASHBOARD_REFRESH_KEY,
  type RefreshBlock,
} from "../src/lib/dashboardRefresh";

const idle: RefreshBlock = {
  mounted: true,
  hidden: false,
  dialogOpen: false,
  renameOpen: false,
  dragActive: false,
  bulkBusy: false,
  inFlight: false,
};

describe("dashboard refresh rules", () => {
  it("defaults to off and honors 30 s, 60 s, and 5 min", () => {
    expect(readRefreshChoice(null)).toBe("off");
    expect(readRefreshChoice("nope")).toBe("off");
    expect(refreshIntervalMs("off")).toBe(0);
    expect(refreshIntervalMs("30s")).toBe(30_000);
    expect(refreshIntervalMs("60s")).toBe(60_000);
    expect(refreshIntervalMs("5m")).toBe(300_000);
    expect(refreshDecision("off", idle)).toBe("off");
    expect(refreshDecision("30s", idle)).toBe("run");
  });

  it("saves the choice in this browser", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    writeStoredChoice(storage, "60s");
    expect(store.get(DASHBOARD_REFRESH_KEY)).toBe("60s");
    expect(readRefreshChoice(storage.getItem(DASHBOARD_REFRESH_KEY))).toBe("60s");
  });

  it("pauses in a hidden tab and skips a dialog, rename, drag, bulk action, or stacked request", () => {
    expect(refreshDecision("30s", { ...idle, hidden: true })).toBe("pause");
    expect(refreshDecision("30s", { ...idle, dialogOpen: true })).toBe("skip");
    expect(refreshDecision("30s", { ...idle, renameOpen: true })).toBe("skip");
    expect(refreshDecision("30s", { ...idle, dragActive: true })).toBe("skip");
    expect(refreshDecision("30s", { ...idle, bulkBusy: true })).toBe("skip");
    expect(refreshDecision("30s", { ...idle, inFlight: true })).toBe("skip");
    expect(refreshDecision("30s", { ...idle, mounted: false })).toBe("off");
  });

  it("backs off after a failure and returns to the interval after success", () => {
    expect(backoffMs(30_000, 0)).toBe(30_000);
    expect(backoffMs(30_000, 1)).toBe(60_000);
    expect(backoffMs(30_000, 2)).toBe(120_000);
    expect(backoffMs(60_000, 4)).toBe(300_000);
  });

  it("keeps folder, search, sort, and scroll, and drops a diagram that disappeared", () => {
    const next = viewAfterRefresh(
      {
        folder: "Sites",
        search: "core",
        namesOnly: true,
        tagFilter: ["lab"],
        view: "list",
        selected: ["Sites/Core.mmd", "Sites/Gone.mmd"],
        scrollTop: 240,
        scrollLeft: 0,
      },
      new Set(["Sites/Core.mmd"]),
    );
    expect(next.folder).toBe("Sites");
    expect(next.search).toBe("core");
    expect(next.view).toBe("list");
    expect(next.scrollTop).toBe(240);
    expect(next.selected).toEqual(["Sites/Core.mmd"]);
  });

  it("fetches a thumbnail again only when the modified time changed", () => {
    expect(thumbnailNeedsFetch(100, 100)).toBe(false);
    expect(thumbnailNeedsFetch(100, 200)).toBe(true);
    expect(thumbnailNeedsFetch(null, 100)).toBe(true);
  });

  it("does not start a timer from the editor or presentation", () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const editor = readFileSync(path.join(dir, "../src/pages/EditorPage.tsx"), "utf8");
    const present = readFileSync(path.join(dir, "../src/pages/PresentPage.tsx"), "utf8");
    expect(editor).not.toContain("useDashboardAutoRefresh");
    expect(present).not.toContain("useDashboardAutoRefresh");
    expect(editor).not.toContain("dashboardRefresh");
  });
});

function Harness({
  active,
  blocked,
  refresh,
}: {
  active: boolean;
  blocked: () => { dialogOpen: boolean; renameOpen: boolean; dragActive: boolean; bulkBusy: boolean };
  refresh: () => Promise<void>;
}) {
  const state = useDashboardAutoRefresh({ active, blocked, refresh });
  return (
    <div>
      <span data-choice>{state.choice}</span>
      <span data-note>{state.note ?? ""}</span>
      <button type="button" onClick={() => state.setChoice("30s")}>
        30 s
      </button>
      <button type="button" onClick={() => state.setChoice("off")}>
        Off
      </button>
    </div>
  );
}

describe("dashboard refresh timer", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  function render(props: {
    active?: boolean;
    blocked?: () => { dialogOpen: boolean; renameOpen: boolean; dragActive: boolean; bulkBusy: boolean };
    refresh: () => Promise<void>;
  }) {
    act(() => {
      root.render(
        <Harness
          active={props.active ?? true}
          blocked={props.blocked ?? (() => ({ dialogOpen: false, renameOpen: false, dragActive: false, bulkBusy: false }))}
          refresh={props.refresh}
        />,
      );
    });
  }

  it("waits 30 seconds, and Off and leaving the dashboard stop the timer", async () => {
    const refresh = vi.fn(async () => undefined);
    render({ refresh });
    act(() => {
      host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_999);
    });
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => {
      host.querySelectorAll("button")[1]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => {
      host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh while the tab is hidden, then refreshes once it is visible", async () => {
    const refresh = vi.fn(async () => undefined);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    render({ refresh });
    act(() => {
      host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(refresh).not.toHaveBeenCalled();
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("skips a tick while a dialog is open and does not stack a second request", async () => {
    let release: () => void = () => undefined;
    const refresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    let dialogOpen = true;
    render({ refresh, blocked: () => ({ dialogOpen, renameOpen: false, dragActive: false, bulkBusy: false }) });
    act(() => {
      host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(refresh).not.toHaveBeenCalled();
    dialogOpen = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
    });
  });
});
