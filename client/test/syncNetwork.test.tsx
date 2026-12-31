/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SyncNetworkNotice } from "../src/components/SyncNetworkNotice";
import { SyncPanel } from "../src/components/SyncPanel";
import { clearSyncNetworkDismissal } from "../src/lib/syncNetwork";
import { publishSyncStatus, resetSyncSummaryForTests, SYNC_SUMMARY_MS } from "../src/lib/syncSummary";
import type { NetworkAccess, SyncStatus, SyncSummary } from "../src/types";

const lan: NetworkAccess = { addresses: ["192.0.2.10"], source: "host-setting" };
let summary: SyncSummary;

vi.mock("../src/api", () => ({ api: { syncSummary: vi.fn(async () => summary) } }));

describe("Git sync while NerdGram is open to a network", () => {
  let root: Root;
  let host: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    resetSyncSummaryForTests();
    clearSyncNetworkDismissal();
    summary = {
      enabled: true,
      place: "GitHub",
      autoPull: false,
      syncing: false,
      behind: 0,
      conflicts: 0,
      waiting: [],
      network: lan,
      error: null,
      lastSyncAt: null,
      lastPullAt: null,
    };
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const render = (node: React.ReactNode) => act(async () => root.render(<MemoryRouter>{node}</MemoryRouter>));
  const answer = async (network: NetworkAccess | null) => {
    summary = { ...summary, network };
    await act(async () => void (await vi.advanceTimersByTimeAsync(SYNC_SUMMARY_MS)));
  };
  const brief = () => host.querySelector("[data-testid='sync-network-brief']");
  const highlighted = () => host.querySelector("[data-testid='sync-panel']")?.hasAttribute("data-network");

  it("highlights the sidebar card, names the address, and links to the notice", async () => {
    await render(<SyncPanel />);
    expect(highlighted()).toBe(true);
    expect(brief()?.textContent).toContain("192.0.2.10");
    expect(brief()?.querySelector("a")?.getAttribute("href")).toBe("/settings#sync-network");
  });

  it("stays quiet when only this computer can open it, or sync is off", async () => {
    summary.network = null;
    await render(<SyncPanel />);
    expect([highlighted(), brief()]).toEqual([false, null]);
    summary.enabled = false;
    await answer(lan);
    expect(host.textContent).toBe("");
  });

  it("stays dismissed for that address, and comes back for another or after it was closed", async () => {
    await render(<SyncPanel />);
    const dismiss = () => act(async () => brief()!.querySelector("button")!.click());
    await dismiss();
    expect([highlighted(), brief()]).toEqual([false, null]);
    await answer({ ...lan });
    expect(brief()).toBeNull();
    await answer({ ...lan, addresses: ["198.51.100.7"] });
    expect(brief()?.textContent).toContain("198.51.100.7");
    await dismiss();
    await answer(null);
    await answer({ ...lan, addresses: ["198.51.100.7"] });
    expect(brief()).not.toBeNull();
  });

  it("keeps the warning when a pull or the switch answers with the full status", async () => {
    await render(<SyncPanel />);
    await act(async () => publishSyncStatus({ ...summary, conflicts: [], network: lan } as unknown as SyncStatus));
    expect(brief()).not.toBeNull();
  });

  it.each([
    ["the Host setting", lan, false, "Under Address and port, save 127.0.0.1"],
    ["HOST", { ...lan, source: "host-env" as const }, false, "HOST is set where NerdGram starts"],
    ["a proxy", { ...lan, source: "allowed-hosts" as const }, false, "NERDGRAM_ALLOWED_HOSTS lets a proxy"],
    ["Docker", { ...lan, source: "allowed-hosts" as const }, true, `127.0.0.1:${window.location.port || "8787"}:`],
  ])("says how to close it for %s", async (_name, access, docker, text) => {
    await render(<SyncNetworkNotice access={access} place="GitHub" docker={docker} />);
    expect(host.textContent).toContain(text);
  });

  it("shortens a long list of addresses, and words an empty one", async () => {
    await render(<SyncNetworkNotice access={{ ...lan, addresses: ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"] }} place="GitHub" docker={false} />);
    expect(host.textContent).toContain("192.0.2.1, 192.0.2.2 and 2 more");
    await render(<SyncNetworkNotice access={{ ...lan, addresses: [] }} place="GitHub" docker={false} />);
    expect(host.textContent).toContain("every network address of this computer");
  });
});
