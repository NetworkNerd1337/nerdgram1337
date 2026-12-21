/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const { findValue, search } = vi.hoisted(() => ({ findValue: vi.fn(), search: vi.fn() }));

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {},
  api: { templates: vi.fn(async () => ({ templates: [] })), findValue, search },
}));

import { CommandPaletteRoot } from "../src/components/CommandPalette";

function Where() {
  const { pathname, search: query } = useLocation();
  return <output>{pathname + query}</output>;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("find a value in the command palette", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.clearAllMocks();
  });

  const type = async (text: string) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <Where />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
    });
    const input = document.querySelector<HTMLInputElement>("input[aria-label='Search commands']")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 320));
    });
  };

  const options = () => [...document.querySelectorAll<HTMLButtonElement>(".palette [role='option']")];

  const serial = {
    query: "SN-TEST-0001",
    as: "text",
    truncated: false,
    documents: [
      {
        kind: "racks",
        path: "Sites/Row-A.racks.json",
        name: "Row A",
        more: 0,
        matches: [
          { where: "Device core-sw1", field: "Serial", value: "SN-TEST-0001", relation: "equal", target: { view: "devices", row: "d1", field: "serial" } },
        ],
      },
    ],
  };

  it("lists the document, the place, and the marked value, and opens the match", async () => {
    search.mockResolvedValue({ query: "SN-TEST-0001", hits: [], truncated: false });
    findValue.mockResolvedValue(serial);
    await type("SN-TEST-0001");
    const row = options()[0]!;
    expect(row.querySelector(".palette-title")?.textContent).toBe("Row A");
    expect(row.querySelector(".palette-section")?.textContent).toBe("Rack elevation · Device core-sw1 · Serial");
    expect(row.querySelector("mark")?.textContent).toBe("SN-TEST-0001");
    await act(async () => row.click());
    expect(document.querySelector("output")?.textContent).toBe("/tools/racks/edit/Sites/Row-A.racks.json?view=devices&row=d1&field=serial");
  });

  it("keeps the diagram results when the value search fails", async () => {
    search.mockResolvedValue({
      query: "core-sw1",
      truncated: false,
      hits: [{ path: "A.mmd", name: "A.mmd", title: null, rank: 5, field: "text", label: "Node label", line: 2, snippet: "core-sw1", matchStart: 0, matchLength: 8 }],
    });
    findValue.mockRejectedValue(new Error("offline"));
    await type("core-sw1");
    expect(options().map((row) => row.querySelector(".palette-title")?.textContent)).toContain("A");
  });

  it("does not ask for one letter", async () => {
    search.mockResolvedValue({ query: "a", hits: [], truncated: false });
    await type("a");
    expect(search).toHaveBeenCalled();
    expect(findValue).not.toHaveBeenCalled();
  });
});
