/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NeighborCheckResult } from "../../server/src/cableMap/neighborCheck.ts";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";
import { api } from "../src/api";
import { CableEditor } from "../src/cable/CableEditor";
import { CableNeighborCheck } from "../src/cable/CableNeighborCheck";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { setCableLeaveFlush } from "../src/lib/cableLeave";

vi.mock("../src/hooks/useCircuitDirectory", () => ({ useCircuitDirectory: () => null }));
vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  api: {
    checkCableNeighbors: vi.fn(),
    linkedIdUsage: vi.fn(async () => ({ path: "", diagrams: [], ids: {} })),
    readCableMap: vi.fn(async () => {
      const doc = emptyCableMap("Lab");
      doc.runs = ["C-1", "C-2"].map((label, index) => ({ ...blankRun(`r${index + 1}`), label }));
      return { path: "Lab.cablemap.json", hash: "abc", document: doc };
    }),
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({})),
    releaseLock: vi.fn(async () => undefined),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
  },
}));

const finding = (kind: string, cable: string, message: string, path = "Lab.cablemap.json") => ({ kind, line: 3, device: "sw1", port: "Gi1/0/1", neighbor: "sw3", neighborPort: "Gi1/0/1", cable, path: cable ? path : "", message });
const RESULT = {
  path: "Lab.cablemap.json",
  protocol: "cdp",
  devices: ["sw1"],
  neighbors: 3,
  matched: 0,
  differences: 3,
  unseen: 1,
  more: 0,
  notes: ["One note."],
  summary: "Read 3 neighbors.",
  findings: [finding("different", "C-2", "Goes elsewhere."), finding("different", "X-1", "In another map.", "Other.cablemap.json"), finding("missing", "", "No cable."), finding("unseen", "C-1", "Quiet port.")],
} as NeighborCheckResult;

describe("Check neighbors", () => {
  let root: Root;
  let host: HTMLElement;
  const check = vi.mocked(api.checkCableNeighbors);
  const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent) === name)!;
  const click = (name: string) => act(async () => button(name).click());
  const type = (selector: string, value: string) =>
    act(() => {
      const field = host.querySelector<HTMLTextAreaElement | HTMLInputElement>(selector)!;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const render = (node: React.ReactNode, route = "/") => act(async () => root.render(<MemoryRouter initialEntries={[route]}>{node}</MemoryRouter>));

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    check.mockReset().mockResolvedValue(RESULT);
  });
  afterEach(() => {
    act(() => root.unmount());
    setCableLeaveFlush(null);
    document.body.innerHTML = "";
  });

  it("groups the findings, and drops them when the paste changes", async () => {
    const show = vi.fn();
    await render(<CableNeighborCheck path="Lab.cablemap.json" onShowCable={show} />);
    expect(button("Check").disabled).toBe(true);
    type("textarea", "sw1#show cdp neighbors detail");
    type("input", "sw1");
    await click("Check");
    expect(check).toHaveBeenCalledWith("Lab.cablemap.json", "sw1#show cdp neighbors detail", "sw1", expect.anything());
    expect([...host.querySelectorAll("h3")].map((item) => item.textContent)).toEqual(["Goes to another device (2)", "Not in the map (1)", "Not seen (1)"]);
    expect(host.textContent).toContain("This does not mean the map is wrong.");
    expect(host.querySelector("li a")!.getAttribute("href")).toContain("Other.cablemap.json");
    await click("Show C-2 in the schedule");
    expect(show).toHaveBeenCalledWith("C-2");
    type("textarea", "something else");
    expect(host.querySelectorAll("h3")).toHaveLength(0);
  });

  it("saves open edits first, and shows a refusal", async () => {
    await render(<CableNeighborCheck path="Lab.cablemap.json" onShowCable={() => undefined} />);
    type("textarea", "x");
    setCableLeaveFlush(async () => false);
    await click("Check");
    expect(check).not.toHaveBeenCalled();
    expect(host.querySelector("[role='alert']")!.textContent).toContain("Save or undo the open edits");
    setCableLeaveFlush(async () => true);
    check.mockRejectedValueOnce(new Error("That text is not CDP or LLDP detail."));
    await click("Check");
    expect(host.querySelector("[role='alert']")!.textContent).toBe("That text is not CDP or LLDP detail.");
  });

  it("filters a schedule that is already open", async () => {
    await render(
      <CommandPaletteRoot>
        <CableEditor filePath="Lab.cablemap.json" />
      </CommandPaletteRoot>,
      "/tools/cables/edit/Lab.cablemap.json",
    );
    await click("Check neighbors");
    type("#cable-neighbor-check textarea", "x");
    await click("Check");
    const labels = () => [...host.querySelectorAll<HTMLInputElement>("#cable-panel-grid input, .cable-table input")].map((item) => item.value).filter((value) => /^C-\d$/.test(value));
    expect(new Set(labels())).toEqual(new Set(["C-1", "C-2"]));
    await click("Show C-2 in the schedule");
    expect(new Set(labels())).toEqual(new Set(["C-2"]));
  });
});
