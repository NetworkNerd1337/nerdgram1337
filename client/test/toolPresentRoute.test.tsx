/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import { emptyRunbook } from "../../server/src/runbooks/model.ts";

const apiMock = vi.hoisted(() => ({
  readRunbook: vi.fn(),
  readCircuitInventory: vi.fn(),
  readCableMap: vi.fn(),
  readRackElevation: vi.fn(),
  readIpPlan: vi.fn(),
  readFile: vi.fn(),
  acquireLock: vi.fn(),
  tree: vi.fn(async () => ({ tree: [] })),
}));

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  api: apiMock,
}));

import { cableMapPresentHref } from "../src/lib/cablePaths";
import { circuitInventoryPresentHref } from "../src/lib/circuitPaths";
import { ipPlanPresentHref } from "../src/lib/ipPlanPaths";
import { racksPresentHref } from "../src/lib/rackPaths";
import { runbookPresentHref } from "../src/lib/runbookPaths";
import { toolPresentKind } from "../src/lib/toolPresent";
import { PresentPage } from "../src/pages/PresentPage";

function Where() {
  const location = useLocation();
  return <span data-testid="where">{location.pathname + location.search}</span>;
}

function where(): string {
  return document.querySelector("[data-testid='where']")?.textContent ?? "";
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("toolPresentKind", () => {
  it("chooses the view from the file type", () => {
    expect(toolPresentKind("Cables/HQ.cablemap.json")).toBe("cable");
    expect(toolPresentKind("WAN/Circuits.circuits.json")).toBe("circuits");
    expect(toolPresentKind("Changes/Core swap.runbook.json")).toBe("runbook");
    expect(toolPresentKind("Racks/Hall.racks.json")).toBe("racks");
    expect(toolPresentKind("Plans/Lab.ipplan.json")).toBe("ipplan");
  });

  it("leaves diagrams and other files to the diagram view", () => {
    expect(toolPresentKind("Sites/Access.mmd")).toBeNull();
    expect(toolPresentKind("Sites/Access.network.json")).toBeNull();
    expect(toolPresentKind("")).toBeNull();
  });
});

describe("tool Present links", () => {
  it("point at the read-only /present route, not the editor", () => {
    expect(cableMapPresentHref("Cables/HQ.cablemap.json")).toBe("/present/Cables/HQ.cablemap.json");
    expect(circuitInventoryPresentHref("WAN/Circuits.circuits.json")).toBe("/present/WAN/Circuits.circuits.json");
    expect(runbookPresentHref("Changes/Core swap.runbook.json")).toBe("/present/Changes/Core swap.runbook.json");
    expect(racksPresentHref("Racks/Hall.racks.json")).toBe("/present/Racks/Hall.racks.json");
    expect(ipPlanPresentHref("Plans/Lab.ipplan.json")).toBe("/present/Plans/Lab.ipplan.json");
  });
});

describe("tool Present route", () => {
  let root: Root | null = null;
  let fullscreenTargets: Element[] = [];

  beforeEach(() => {
    fullscreenTargets = [];
    apiMock.readRunbook.mockReset();
    apiMock.readCircuitInventory.mockReset();
    apiMock.acquireLock.mockReset();
    apiMock.readFile.mockReset();
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value(this: HTMLElement) {
        fullscreenTargets.push(this);
        return Promise.resolve();
      },
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    delete (HTMLElement.prototype as { requestFullscreen?: unknown }).requestFullscreen;
  });

  async function render(entries: string[]) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
          <Routes>
            <Route path="/present/*" element={<PresentPage />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await flush();
  }

  it("shows a runbook read-only, in one full screen container, without an edit lock", async () => {
    apiMock.readRunbook.mockResolvedValue({ path: "Changes/Core.runbook.json", hash: "h", document: emptyRunbook("Core") });
    await render(["/?folder=Changes", "/present/Changes/Core.runbook.json"]);

    expect(apiMock.readRunbook).toHaveBeenCalledWith("Changes/Core.runbook.json");
    expect(apiMock.acquireLock).not.toHaveBeenCalled();
    expect(apiMock.readFile).not.toHaveBeenCalled();
    const roots = document.querySelectorAll("#presentation-root");
    expect(roots).toHaveLength(1);
    expect(roots[0].classList.contains("tool-present-host")).toBe(true);
    expect(roots[0].getAttribute("data-kind")).toBe("runbook");
    expect(fullscreenTargets).toEqual([roots[0]]);
    expect(document.querySelector(".cable-present-heading")?.textContent).toBe("Core");
    expect(document.title).toContain("Core");
  });

  it("Exit goes back to the exact view Present was opened from", async () => {
    apiMock.readRunbook.mockResolvedValue({ path: "Changes/Core.runbook.json", hash: "h", document: emptyRunbook("Core") });
    await render(["/?folder=Changes&view=list", "/present/Changes/Core.runbook.json"]);
    const exit = document.querySelector<HTMLButtonElement>("button[aria-label='Exit presentation']");
    expect(exit).not.toBeNull();
    await act(async () => exit?.click());
    await flush();
    expect(where()).toBe("/?folder=Changes&view=list");
    expect(document.querySelector("#presentation-root")).toBeNull();
  });

  it("Exit on a direct link opens the dashboard", async () => {
    apiMock.readCircuitInventory.mockResolvedValue({
      path: "WAN/Circuits.circuits.json",
      hash: "h",
      document: emptyCircuitInventory("Circuits"),
    });
    await render(["/present/WAN/Circuits.circuits.json"]);
    expect(document.querySelector("#presentation-root")?.getAttribute("data-kind")).toBe("circuits");
    await act(async () => document.querySelector<HTMLButtonElement>("button[aria-label='Exit presentation']")?.click());
    await flush();
    expect(where()).toBe("/");
  });

  it("shows a loading state in the same container before the document arrives", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    apiMock.readRunbook.mockReturnValue(new Promise((r) => (resolve = r)));
    await render(["/", "/present/Changes/Core.runbook.json"]);
    const host = document.querySelector("#presentation-root");
    expect(host?.querySelector("[role='status']")?.textContent).toBe("Opening Core…");
    await act(async () => resolve({ path: "Changes/Core.runbook.json", hash: "h", document: emptyRunbook("Core") }));
    await flush();
    expect(document.querySelector("#presentation-root")).toBe(host);
    expect(document.querySelector(".cable-present-heading")?.textContent).toBe("Core");
  });

  it("explains a missing document and Esc still leaves", async () => {
    apiMock.readRunbook.mockRejectedValue(new Error("Change runbook not found"));
    await render(["/?folder=Nope", "/present/Nope/Gone.runbook.json"]);
    expect(document.querySelector("[role='alert']")?.textContent).toBe("Could not open Gone. Change runbook not found");
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flush();
    expect(where()).toBe("/?folder=Nope");
  });

  it("keeps diagrams on the diagram view", async () => {
    apiMock.readFile.mockReturnValue(new Promise(() => undefined));
    await render(["/", "/present/Sites/Access.mmd"]);
    expect(apiMock.readFile).toHaveBeenCalledWith("Sites/Access.mmd");
    expect(apiMock.readRunbook).not.toHaveBeenCalled();
    expect(document.querySelector(".tool-present-host")).toBeNull();
  });
});
