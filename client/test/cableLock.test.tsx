/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

const acquireLock = vi.hoisted(() => vi.fn());
const releaseLock = vi.hoisted(() => vi.fn());

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 400;
    code = "invalid";
  },
  api: {
    readCableMap: vi.fn(async () => ({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    })),
    acquireLock,
    heartbeatLock: vi.fn(async () => ({ heartbeatEveryMs: 60_000 })),
    releaseLock,
    toggleFavorite: vi.fn(),
    trashCableMap: vi.fn(),
    writeCableMap: vi.fn(),
    exportCableDiagram: vi.fn(),
  },
}));

import { CableEditor } from "../src/cable/CableEditor";

describe("cable map lock", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    acquireLock.mockReset();
    releaseLock.mockReset();
    vi.restoreAllMocks();
  });

  it("asks for a lock on the cable map path", async () => {
    acquireLock.mockResolvedValue({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
    releaseLock.mockResolvedValue(undefined);
    const beacon = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CableEditor filePath="Sites/Lab.cablemap.json" draft={null} onSaved={() => undefined} />
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(acquireLock).toHaveBeenCalledWith("Sites/Lab.cablemap.json", expect.any(String));
    expect(host.textContent).not.toContain("Only .mmd diagram files are supported");
    expect(host.textContent).toContain("You have this cable map open.");
  });
});
