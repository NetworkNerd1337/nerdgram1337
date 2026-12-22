/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api";
import { scheduleLockRelease } from "../src/lib/editorSession";

const closePage = () => window.dispatchEvent(new Event("pagehide"));

describe("closing a page with a lock on the way", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["acquireLock", "pollLock", "takeoverLock"] as const)("cancels an unanswered %s, and nothing once it is answered", async (name) => {
    const beacon = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    let answer: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    const lock = api[name]("Lab.mmd", "tab-a");
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as { requestId: string };
    expect(sent.requestId).toMatch(/^[0-9a-f]{32}$/);

    closePage();
    expect(beacon).toHaveBeenCalledTimes(1);
    const [url, body] = beacon.mock.calls[0]!;
    expect(url).toBe("/api/lock/release");
    expect(JSON.parse(await (body as Blob).text())).toEqual({ path: "Lab.mmd", requestId: sent.requestId });

    answer(new Response(JSON.stringify({ token: "tok" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await lock;
    closePage();
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it("runs a delayed release at once, and only once", () => {
    vi.useFakeTimers();
    const release = vi.fn();
    scheduleLockRelease("Lab.mmd", release);
    closePage();
    expect(release).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(release).toHaveBeenCalledTimes(1);
  });
});
