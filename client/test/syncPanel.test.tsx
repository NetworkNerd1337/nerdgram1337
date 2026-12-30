/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api";
import { SyncConflictAlert } from "../src/components/SyncConflictAlert";
import { SyncPanel } from "../src/components/SyncPanel";
import { onLibraryChange } from "../src/lib/libraryChange";
import { resetSyncSummaryForTests, syncPanelState, SYNC_SUMMARY_MS } from "../src/lib/syncSummary";
import type { SyncStatus, SyncSummary } from "../src/types";

const connected: SyncSummary = {
  enabled: true,
  place: "GitHub",
  autoPull: false,
  syncing: false,
  behind: 0,
  conflicts: 0,
  waiting: [],
  error: null,
  lastSyncAt: "2026-12-29T12:00:00.000Z",
  lastPullAt: null,
};
let summary: SyncSummary;

/** The full status a pull or the switch answers with. */
function answer(over: Partial<SyncStatus>): SyncStatus {
  return { ...connected, conflicts: [], ...over } as unknown as SyncStatus;
}

vi.mock("../src/api", () => ({
  api: { syncSummary: vi.fn(async () => summary), pullGithub: vi.fn(), setAutoPull: vi.fn() },
}));

describe("Git sync outside Settings", () => {
  let root: Root;
  let host: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    resetSyncSummaryForTests();
    summary = { ...connected };
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  async function show() {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <SyncConflictAlert />
          <SyncPanel />
        </MemoryRouter>,
      );
    });
  }
  const alert = () => host.querySelector<HTMLAnchorElement>("[data-testid='sync-conflict-alert']");
  const toggle = () => host.querySelector<HTMLInputElement>("[data-testid='sync-panel-auto-pull']")!;
  const pull = () => [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Pull now"))!;

  it("shows nothing until Git sync is connected", async () => {
    summary = { ...connected, enabled: false, conflicts: 2 };
    await show();
    expect(host.textContent).toBe("");
  });

  it("says that the setup is not finished until a repository is connected", async () => {
    const notice = () => host.querySelector("[data-testid='sync-unfinished']");
    summary = { ...connected, enabled: false, unfinished: true, lastSyncAt: null };
    await show();
    expect(notice()?.textContent).toContain("You are signed in to GitHub, but your library is not syncing yet.");
    expect(notice()?.querySelector("a")?.textContent).toBe("Choose a repository");
    expect(notice()?.querySelector("a")?.getAttribute("href")).toBe("/settings#sync-finish");
    expect(toggle()).toBeNull();

    summary = { ...connected, unfinished: false };
    await act(async () => void (await vi.advanceTimersByTimeAsync(SYNC_SUMMARY_MS)));
    expect(notice()).toBeNull();
    expect(toggle()).not.toBeNull();
  });

  it("names another Git server, where the repository is already chosen", async () => {
    summary = { ...connected, enabled: false, unfinished: true, place: "git.example.com", lastSyncAt: null };
    await show();
    expect(host.textContent).toContain("You are signed in to git.example.com");
    expect(host.querySelector("a")?.textContent).toBe("Finish setup");
  });

  it("asks once for both places, and the alert goes away after the last conflict", async () => {
    summary = { ...connected, autoPull: true, conflicts: 2, error: { code: "conflicts", message: "x" } };
    await show();
    expect(api.syncSummary).toHaveBeenCalledTimes(1);
    expect(alert()?.getAttribute("href")).toBe("/settings#sync-conflicts");
    expect(alert()?.textContent).toContain("2 files need your choice");
    expect(host.querySelector(".sync-panel-state a")?.getAttribute("href")).toBe("/settings#sync-conflicts");
    expect(toggle().checked).toBe(true);

    summary = { ...connected, autoPull: true };
    await act(async () => void (await vi.advanceTimersByTimeAsync(SYNC_SUMMARY_MS)));
    expect(alert()).toBeNull();
    expect(host.textContent).toContain("In step with GitHub");
  });

  it("pulls on demand and says that the library changed only when it did", async () => {
    await show();
    const changed = vi.fn();
    const stop = onLibraryChange(changed);
    vi.mocked(api.pullGithub).mockResolvedValue(answer({}));
    await act(async () => pull().click());
    expect(changed).not.toHaveBeenCalled();
    vi.mocked(api.pullGithub).mockResolvedValue(answer({ lastPullAt: "2026-12-29T12:05:00.000Z" }));
    await act(async () => pull().click());
    expect(changed).toHaveBeenCalledTimes(1);
    vi.mocked(api.pullGithub).mockRejectedValue(new Error("Sync is not on."));
    await act(async () => pull().click());
    expect(host.textContent).toContain("Sync is not on.");
    stop();
  });

  it("turns automatic pull on from the switch", async () => {
    await show();
    expect(toggle().getAttribute("role")).toBe("switch");
    expect(toggle().checked).toBe(false);
    vi.mocked(api.setAutoPull).mockResolvedValue(answer({ autoPull: true }));
    await act(async () => toggle().click());
    expect(api.setAutoPull).toHaveBeenCalledWith(true);
    expect(toggle().checked).toBe(true);
  });

  it("puts the state in one line", () => {
    const text = (over: Partial<SyncSummary>) => syncPanelState({ ...connected, ...over }).text;
    expect(text({ waiting: ["Sites/Core.mmd"] })).toBe("Changes from GitHub come in after Core is closed.");
    expect(text({ waiting: ["A.mmd", "B.mmd"] })).toBe("Changes from GitHub come in after 2 open files are closed.");
    expect(text({ error: { code: "not_fast_forward", message: "" } })).toBe("GitHub has changes to pull");
    expect(text({ error: { code: "offline", message: "" } })).toContain("Cannot reach GitHub");
    expect(syncPanelState({ ...connected, error: { code: "auth_revoked", message: "" } })).toMatchObject({ tone: "warn", to: "/settings#github-sync" });
  });
});
