/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockHappyFetch } from "./mockHappyFetch";
import { guardBack, guardDirtyClick } from "../src/lib/unsavedLeave";

describe("unsaved editor navigation", () => {
  beforeEach(() => {
    mockHappyFetch();
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("opens a guide in a new tab when the link would leave the editor", () => {
    const anchor = document.createElement("a");
    anchor.href = "/docs/docs/features.md#editor-at-a-glance";
    document.body.appendChild(anchor);
    const opened: string[] = [];
    const original = window.open;
    window.open = ((url?: string | URL) => {
      opened.push(String(url));
      return null;
    }) as typeof window.open;
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    let asked = "";
    anchor.addEventListener("click", (click) => guardDirtyClick(click, (href) => {
      asked = href;
    }));
    anchor.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(opened[0]).toContain("/docs/docs/features.md");
    expect(asked).toBe("");
    window.open = original;
  });

  it("asks before an in-app link that is not a guide", () => {
    const anchor = document.createElement("a");
    anchor.href = "/settings";
    document.body.appendChild(anchor);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    let asked = "";
    anchor.addEventListener("click", (click) => guardDirtyClick(click, (href) => {
      asked = href;
    }));
    anchor.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(asked).toBe("/settings");
  });

  it("leaves a new-tab link alone", () => {
    const anchor = document.createElement("a");
    anchor.href = "/docs/docs/features.md";
    anchor.target = "_blank";
    document.body.appendChild(anchor);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    let asked = "";
    anchor.addEventListener("click", (click) => guardDirtyClick(click, (href) => {
      asked = href;
    }));
    anchor.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(asked).toBe("");
  });
});

describe("Back while an editor is dirty", () => {
  const start = window.history;
  let entries: unknown[] = [];
  let pending: (() => void)[] = [];
  /** A history whose back() finishes when `settle` is called, as a browser's does. */
  beforeEach(() => {
    entries = [{ page: true }];
    pending = [];
    const pop = () => {
      entries.pop();
      window.dispatchEvent(new Event("popstate"));
    };
    Object.defineProperty(window, "history", {
      configurable: true,
      value: {
        get state() {
          return entries.at(-1);
        },
        pushState: (state: unknown) => entries.push(state),
        back: () => pending.push(pop),
      },
    });
  });
  afterEach(() => Object.defineProperty(window, "history", { configurable: true, value: start }));
  const settle = () => pending.splice(0).forEach((run) => run());

  it("asks on Back, and puts the page's history back when the editor is clean", () => {
    let asked = 0;
    const drop = guardBack(() => (asked += 1), () => false);
    window.history.back();
    settle();
    expect([asked, entries.length]).toEqual([1, 2]);
    drop();
    settle();
    expect([asked, entries.length]).toEqual([1, 1]);
  });

  it("does not take its own entry leaving for a press of Back", () => {
    let asked = 0;
    const ask = () => (asked += 1);
    guardBack(ask, () => false)();
    // Dirty, clean, and dirty again, all before the first entry is gone.
    guardBack(ask, () => false)();
    const drop = guardBack(ask, () => false);
    settle();
    expect([asked, entries.length]).toEqual([0, 2]);
    window.history.back();
    settle();
    expect(asked).toBe(1);
    drop();
    settle();
    expect(entries).toHaveLength(1);
  });

  it("leaves the history alone when the page is already going back", () => {
    guardBack(() => undefined, () => true)();
    expect(pending).toHaveLength(0);
  });
});
