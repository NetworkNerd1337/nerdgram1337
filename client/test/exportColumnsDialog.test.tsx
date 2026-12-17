/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExportColumnsDialog } from "../src/components/ExportColumnsDialog";
import { CIRCUIT_COLUMNS, CIRCUIT_EXPORT_SUGGESTED } from "../../server/src/circuits/model.ts";

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mount(onConfirm = vi.fn(), onClose = vi.fn()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <ExportColumnsDialog
        exportLabel="PDF"
        confirmLabel="Export PDF"
        columns={CIRCUIT_COLUMNS}
        suggested={CIRCUIT_EXPORT_SUGGESTED}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
  });
  return { onConfirm, onClose };
}

const dialog = () => document.querySelector<HTMLElement>("[role='dialog']")!;
const list = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("[role='listbox']")].find((item) =>
    document.getElementById(item.getAttribute("aria-labelledby") ?? "")?.textContent?.startsWith(name),
  )!;
const options = (name: string) => [...list(name).querySelectorAll<HTMLElement>("[role='option']")].map((item) => item.textContent);
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.getAttribute("aria-label") === name || item.textContent === name,
  )!;
const click = (element: Element, init: MouseEventInit = {}) =>
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, ...init }));
  });
const key = (element: Element, keyName: string, init: KeyboardEventInit = {}) =>
  act(() => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, ...init }));
  });
const option = (name: string, label: string) =>
  [...list(name).querySelectorAll<HTMLElement>("[role='option']")].find((item) => item.textContent === label)!;

describe("export columns dialog", () => {
  it("opens titled for the export with the suggested columns chosen and focus on the available list", () => {
    mount();
    expect(dialog().textContent).toContain("Export columns: PDF");
    expect(options("Columns to export")).toEqual([
      "Circuit ID",
      "Carrier",
      "Service type",
      "Bandwidth",
      "Status",
      "A site",
      "Z site",
      "Contract end",
      "Monthly cost",
    ]);
    expect(options("Available columns")).toContain("Account number");
    expect(options("Available columns")).not.toContain("Carrier");
    expect(document.activeElement).toBe(list("Available columns"));
    expect(list("Available columns").getAttribute("aria-multiselectable")).toBe("true");
    expect(button("Add selected columns").disabled).toBe(true);
    expect(button("Export PDF").disabled).toBe(false);
  });

  it("adds, removes, reorders, and resets, then exports the chosen order", () => {
    const { onConfirm } = mount();
    click(option("Available columns", "Account number"));
    click(option("Available columns", "Notes"), { ctrlKey: true });
    click(button("Add selected columns"));
    expect(options("Columns to export").slice(-2)).toEqual(["Account number", "Notes"]);
    // The moved columns stay selected on the right, so they can be reordered at once.
    click(button("Move up"));
    expect(options("Columns to export").slice(-3)).toEqual(["Account number", "Notes", "Monthly cost"]);
    click(option("Columns to export", "Carrier"));
    click(button("Remove selected columns"));
    expect(options("Columns to export")).not.toContain("Carrier");
    expect(options("Available columns")).toContain("Carrier");
    act(() => {
      option("Available columns", "Carrier").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(options("Columns to export").at(-1)).toBe("Carrier");
    click(button("Reset to suggested"));
    expect(options("Columns to export")[1]).toBe("Carrier");
    click(button("Export PDF"));
    expect(onConfirm).toHaveBeenCalledWith(CIRCUIT_EXPORT_SUGGESTED);
  });

  it("uses Shift for a range and the keyboard to move columns", () => {
    mount();
    const source = list("Available columns");
    click(option("Available columns", "Account number"));
    click(option("Available columns", "A demarc"), { shiftKey: true });
    expect([...source.querySelectorAll("[aria-selected='true']")].map((item) => item.textContent)).toEqual([
      "Account number",
      "A address",
      "A demarc",
    ]);
    key(source, "Enter");
    expect(options("Columns to export").slice(-3)).toEqual(["Account number", "A address", "A demarc"]);
    const target = list("Columns to export");
    key(target, "Home");
    key(target, "ArrowDown", { shiftKey: true });
    key(target, "Enter");
    expect(options("Columns to export").slice(0, 2)).toEqual(["Service type", "Bandwidth"]);
  });

  it("blocks the export with no columns chosen, and Enter does not submit", () => {
    const { onConfirm, onClose } = mount();
    click(button("Remove all columns"));
    expect(options("Columns to export")).toEqual([]);
    const confirm = button("Export PDF");
    expect(confirm.disabled).toBe(true);
    const note = document.querySelector("[role='alert']");
    expect(note?.textContent).toBe("Choose at least one column to export.");
    expect(confirm.getAttribute("aria-describedby")).toBe(note?.id);
    expect(list("Columns to export").getAttribute("aria-describedby")).toBe(note?.id);
    act(() => {
      dialog().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onConfirm).not.toHaveBeenCalled();
    click(button("Add all columns"));
    expect(options("Columns to export")).toHaveLength(CIRCUIT_COLUMNS.length);
    expect(button("Add all columns").disabled).toBe(true);
    click(button("Cancel"));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
