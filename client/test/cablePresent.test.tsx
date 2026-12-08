/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  api: {
    readCableMap: vi.fn(async () => ({
      path: "Echo.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Echo"),
    })),
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({})),
    releaseLock: vi.fn(async () => undefined),
    toggleFavorite: vi.fn(),
    trashCableMap: vi.fn(),
    writeCableMap: vi.fn(),
    exportCableDiagram: vi.fn(),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
    rename: vi.fn(),
  },
}));

import { CableEditor } from "../src/cable/CableEditor";
import { CommandPaletteRoot } from "../src/components/CommandPalette";

function SearchProbe() {
  const [params] = useSearchParams();
  return <span data-testid="search">{params.toString()}</span>;
}

describe("cable map present", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("clears present=1 when presentation closes", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/tools/cables/edit/Echo.cablemap.json?present=1"]}>
          <CommandPaletteRoot>
            <CableEditor filePath="Echo.cablemap.json" draft={null} onSaved={() => undefined} />
            <SearchProbe />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="search"]')?.textContent).toBe("present=1");
    const exit = [...host.querySelectorAll("button")].find((button) => button.textContent === "Exit presentation");
    expect(exit).toBeTruthy();
    await act(async () => {
      exit?.click();
    });
    expect(host.querySelector('[data-testid="search"]')?.textContent).toBe("");
  });
});
