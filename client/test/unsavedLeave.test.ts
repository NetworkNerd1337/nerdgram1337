/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockHappyFetch } from "./mockHappyFetch";
import { guardDirtyClick } from "../src/lib/unsavedLeave";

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
