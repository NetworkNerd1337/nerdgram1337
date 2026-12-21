/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";

function mapWithRuns() {
  const doc = emptyCableMap("Echo");
  const first = blankRun("r1");
  first.label = "C-1";
  const second = blankRun("r2");
  second.label = "C-2";
  doc.runs = [first, second];
  return doc;
}

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  api: {
    linkedIdUsage: vi.fn(async () => ({ path: "", diagrams: [], ids: {} })),
    readCableMap: vi.fn(async () => ({ path: "Echo.cablemap.json", hash: "abc", document: mapWithRuns() })),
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

describe("cable map links from library search", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("opens the schedule filtered to the Cable ID in ?cable=", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/tools/cables/edit/Echo.cablemap.json?cable=C-2"]}>
          <CommandPaletteRoot>
            <CableEditor filePath="Echo.cablemap.json" draft={null} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(host.querySelector("input[aria-label='Circuit for C-2']")).not.toBeNull();
    expect(host.querySelector("input[aria-label='Circuit for C-1']")).toBeNull();
  });
});
