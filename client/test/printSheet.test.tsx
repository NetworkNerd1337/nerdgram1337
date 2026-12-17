/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRINT_SHEET_CLASS, PrintSheet } from "../src/components/PrintSheet";

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
});

describe("PrintSheet", () => {
  it("prints the sections once, outside the app, and tidies up after printing", async () => {
    const print = vi.fn();
    window.print = print;
    const done = vi.fn();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root!.render(
        <PrintSheet
          title="CHG1: Core"
          subtitle="Method of procedure"
          sections={[
            { heading: "Change record", layout: "fields", table: [["Field", "Value"], ["Change number", "CHG1"]] },
            { heading: "Steps", table: [["Step", "Task"], ["Pre-check 1", "Save config"]], pageStart: true },
            { heading: "Notes", table: [["Step"]], emptyText: "No steps yet." },
          ]}
          onDone={done}
        />,
      );
    });
    const sheet = document.body.querySelector(":scope > .print-sheet");
    expect(sheet).not.toBeNull();
    expect(host.querySelector(".print-sheet")).toBeNull();
    expect(document.body.classList.contains(PRINT_SHEET_CLASS)).toBe(true);
    expect(sheet!.querySelector("h1")?.textContent).toBe("CHG1: Core");
    expect([...sheet!.querySelectorAll("h2")].map((item) => item.textContent)).toEqual(["Change record", "Steps", "Notes"]);
    expect(sheet!.querySelector(".print-sheet-fields th")?.textContent).toBe("Change number");
    expect(sheet!.querySelectorAll(".is-page-start")).toHaveLength(1);
    expect(sheet!.textContent).toContain("No steps yet.");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(print).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(done).toHaveBeenCalledTimes(1);
    act(() => root!.unmount());
    root = null;
    expect(document.body.classList.contains(PRINT_SHEET_CLASS)).toBe(false);
    expect(document.body.querySelector(".print-sheet")).toBeNull();
  });
});
