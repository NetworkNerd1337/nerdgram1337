/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SyncOpenBanner } from "../src/components/SyncOpenBanner";
import { openElsewhereNotice } from "../src/lib/syncOpenElsewhere";
import { resetSyncSummaryForTests, SYNC_SUMMARY_MS } from "../src/lib/syncSummary";
import type { SyncOpenElsewhere, SyncSummary } from "../src/types";

let summary: SyncSummary;
vi.mock("../src/api", () => ({ api: { syncSummary: vi.fn(async () => summary) } }));

function withFiles(files: SyncOpenElsewhere["files"], over: Partial<SyncOpenElsewhere> = {}): SyncSummary {
  return {
    enabled: true,
    place: "GitHub",
    autoPull: true,
    syncing: false,
    behind: 0,
    conflicts: 0,
    waiting: [],
    openElsewhere: { state: "ok", refused: false, files, ...over },
    error: null,
    lastSyncAt: null,
    lastPullAt: null,
  };
}
const file = (path: string, people: string[], you = false) => ({ path, people, you });
const sentence = (value: SyncSummary, path: string) => {
  const notice = openElsewhereNotice(value, path);
  return notice ? `${notice.who} ${notice.text}`.trim() : null;
};

describe("the text about a file that is open elsewhere", () => {
  it("names each document type", () => {
    const kinds: [string, string][] = [
      ["a/Core.mmd", "diagram"],
      ["Cables.cablemap.json", "cable map"],
      ["Lines.circuits.json", "circuit inventory"],
      ["Change.runbook.json", "change runbook"],
      ["Rack.racks.json", "rack elevation"],
      ["Plan.ipplan.json", "IP and VLAN plan"],
    ];
    for (const [path, kind] of kinds) {
      expect(sentence(withFiles([file(path, ["casey"])]), path)).toMatch(new RegExp(`^casey has this ${kind} open\\.`));
    }
  });

  it("names one or two people, counts more, and handles you and someone with no name", () => {
    const say = (people: string[], you = false) => sentence(withFiles([file("A.mmd", people, you)]), "A.mmd")!.split(" this ")[0];
    expect(say(["casey"])).toBe("casey has");
    expect(say(["sam", "casey"])).toBe("casey and sam have");
    expect(say(["sam", "casey", "lee"])).toBe("casey and 2 others have");
    expect(say(["casey", ""])).toBe("casey and 1 other have");
    expect(say([""])).toBe("Someone else has");
    expect(say([], true)).toBe("You have");
  });

  it("says nothing for another file or while it is off, and matches both Unicode forms", () => {
    expect(openElsewhereNotice(withFiles([file("B.mmd", ["casey"])]), "A.mmd")).toBeNull();
    expect(openElsewhereNotice(withFiles([file("A.mmd", ["casey"])], { state: "off" }), "A.mmd")).toBeNull();
    expect(openElsewhereNotice(null, "A.mmd")).toBeNull();
    expect(openElsewhereNotice(withFiles([file("Zu\u0308rich.mmd", ["casey"])]), "Z\u00fcrich.mmd")).not.toBeNull();
    expect(sentence(withFiles([], { state: "unknown" }), "A.mmd")).toContain("cannot reach GitHub");
  });
});

describe("the banner", () => {
  let root: Root;
  let host: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    resetSyncSummaryForTests();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const show = (hidden = false) => act(async () => root.render(<SyncOpenBanner path="A.mmd" hidden={hidden} />));
  const next = async (value: SyncSummary) => {
    summary = value;
    await act(async () => void (await vi.advanceTimersByTimeAsync(SYNC_SUMMARY_MS)));
  };
  const close = () => act(async () => host.querySelector<HTMLButtonElement>("[aria-label='Dismiss message']")!.click());

  it("can be closed, and comes back for another person or a later visit", async () => {
    summary = withFiles([file("A.mmd", ["casey"])]);
    await show();
    expect(host.textContent).toContain("casey has this diagram open");
    await close();
    expect(host.textContent).toBe("");
    await next(withFiles([file("A.mmd", ["casey"])]));
    expect(host.textContent).toBe("");
    await next(withFiles([file("A.mmd", ["casey", "sam"])]));
    expect(host.textContent).toContain("casey and sam have");
    await close();
    await next(withFiles([]));
    await next(withFiles([file("A.mmd", ["casey", "sam"])]));
    expect(host.textContent).toContain("casey and sam have");
  });

  it("stays out of the way of a local lock", async () => {
    summary = withFiles([file("A.mmd", ["casey"])]);
    await show(true);
    expect(host.textContent).toBe("");
    await show(false);
    expect(host.textContent).toContain("casey");
  });

  it("is in every editor", () => {
    for (const editor of ["pages/EditorPage", "cable/CableEditor", "circuits/CircuitEditor", "runbooks/RunbookEditor", "racks/RackEditor", "ipplans/IpPlanEditor"]) {
      const source = readFileSync(resolve(`src/${editor}.tsx`), "utf8");
      expect(source, editor).toContain("<SyncOpenBanner path=");
    }
  });
});
