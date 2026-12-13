/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BulkTagDialog } from "../src/components/BulkDialogs";
import type { SelectableItem } from "../src/lib/dashboardSelection";

const tags = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return { ...actual, api: { ...actual.api, tags } };
});

const items: SelectableItem[] = [
  { path: "NetworkMap.mmd", kind: "diagram" },
  { path: "WAN.mmd", kind: "diagram" },
  { path: "Welcome.mmd", kind: "diagram" },
];

describe("bulk tag dialog", () => {
  let root: Root | null = null;

  beforeEach(() => {
    tags.mockResolvedValue({ tags: [{ tag: "network", count: 1, diagrams: 1 }] });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  function render(onClose: () => void = () => undefined) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <BulkTagDialog
          items={items}
          selectionTags={[{ tag: "wan", count: 2 }]}
          onClose={onClose}
          onApply={() => undefined}
        />,
      );
    });
  }

  async function flush() {
    await act(async () => {
      await Promise.resolve();
    });
  }

  function input(): HTMLInputElement {
    const node = document.querySelector("input[aria-label='Add a tag'], input[aria-label='Remove a tag']");
    if (!(node instanceof HTMLInputElement)) throw new Error("missing tag input");
    return node;
  }

  function type(text: string) {
    const field = input();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setter?.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  function option(label: string) {
    return [...document.querySelectorAll("[role='option'] button")].find((node) => node.textContent?.includes(label));
  }

  it("stages the typed tag from Enter, Add, and Create, and leaves the confirmation visible", async () => {
    render();
    await flush();
    const field = input();
    act(() => field.focus());
    expect(document.body.textContent).toContain("network");
    type("cloud");
    expect(option("Create")?.textContent).toContain("cloud");
    act(() => {
      option("Create")?.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const stage = document.querySelector(".bulk-tag-stage");
    expect(stage?.textContent).toContain("Will add:");
    expect(stage?.querySelector(".bulk-tag-chip")?.textContent).toBe("cloud");
    expect(document.querySelector(".tag-suggestions")).toBeNull();
    expect(field.getAttribute("aria-expanded")).toBe("false");

    type("edge");
    act(() => option("Create")?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(document.querySelector(".bulk-tag-chip")?.textContent).toBe("edge");
    expect(document.querySelector(".tag-suggestions")).toBeNull();

    type("lab");
    const add = document.querySelector<HTMLButtonElement>(".tag-combobox > button");
    act(() => add?.click());
    expect(document.querySelector(".bulk-tag-chip")?.textContent).toBe("lab");

    act(() => {
      field.blur();
      field.focus();
    });
    const network = option("network");
    act(() => network?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(document.querySelector(".bulk-tag-stage")?.textContent).toContain("Will add:");
    expect(document.querySelector(".bulk-tag-chip")?.textContent).toBe("network");
  });

  it("suggests tags on the selected items in Remove mode, and Escape closes the dialog", async () => {
    const closed = vi.fn();
    render(closed);
    await flush();
    const remove = [...document.querySelectorAll("button")].find((node) => node.textContent === "Remove");
    act(() => remove?.click());
    const field = input();
    act(() => field.focus());
    const listed = [...document.querySelectorAll("[role='option']")].map((node) => node.textContent ?? "").join("\n");
    expect(listed).toContain("wan");
    expect(listed).not.toContain("network");
    expect(document.querySelector(".bulk-tag-stage")?.textContent).toContain("Will remove:");
    act(() => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toHaveBeenCalled();

    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    const block = css.slice(css.indexOf(".bulk-tag-body {"), css.indexOf(".render-progress"));
    expect(block).toContain("gap: var(--dialog-gap)");
    expect(block).toContain("align-items: center");
    expect(block).toContain("position: static");
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
