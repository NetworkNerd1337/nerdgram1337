/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SuggestGroupsDialog } from "../src/components/SuggestGroupsDialog";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const source = "flowchart LR\n  nyc_r1[Router]\n  nyc_sw[Switch]\n";

function renderDialog(onAccept: (next: string) => void, onClose = () => undefined) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(<SuggestGroupsDialog source={source} onClose={onClose} onAccept={onAccept} />);
  });
}

describe("suggest groups dialog", () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
  });

  it("previews a group and writes it only when Accept is clicked", () => {
    const accepted: string[] = [];
    renderDialog((next) => accepted.push(next));
    expect(host?.textContent).toContain("nyc");
    expect(host?.textContent).toContain("Nothing is written until you accept");
    const box = host?.querySelector("input[type='checkbox']") as HTMLInputElement;
    expect(box.checked).toBe(true);
    act(() => {
      host?.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).toContain("subgraph");
    expect(accepted[0]).toContain("nyc_r1");
  });

  it("closes on Escape without accepting, and returns focus", () => {
    const opener = document.createElement("button");
    opener.textContent = "Suggest groups";
    document.body.appendChild(opener);
    opener.focus();
    const accepted: string[] = [];
    let closed = 0;
    renderDialog((next) => accepted.push(next), () => {
      closed += 1;
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toBe(1);
    expect(accepted).toEqual([]);
    expect(document.activeElement).toBe(opener);

    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    closed = 0;
    renderDialog(() => undefined, () => {
      closed += 1;
    });
    const form = host?.querySelector("form");
    const menu = document.createElement("button");
    menu.setAttribute("aria-expanded", "true");
    form?.appendChild(menu);
    act(() => {
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toBe(0);
    menu.setAttribute("aria-expanded", "false");
    act(() => {
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toBe(1);
    opener.remove();
  });

  it("leaves the diagram alone when the only group is unchecked", () => {
    const accepted: string[] = [];
    renderDialog((next) => accepted.push(next));
    const box = host?.querySelector("input[type='checkbox']") as HTMLInputElement;
    act(() => {
      box.click();
    });
    const button = [...(host?.querySelectorAll("button") ?? [])].find((item) => item.textContent === "Accept");
    expect(button?.hasAttribute("disabled")).toBe(true);
    expect(accepted).toEqual([]);
  });
});
