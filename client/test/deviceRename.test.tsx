/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceDocumentUse, DeviceUsage } from "../../server/src/deviceUsage.ts";
import { emptyRackElevation, normalizeRackElevation, type RackElevationDocument } from "../../server/src/racks/model.ts";
import { deviceNamesKey, renameRequest, renameSummary, usedDeviceRenames } from "../src/racks/deviceRenames";

const DOC = normalizeRackElevation({
  ...emptyRackElevation("Hall"),
  racks: [{ id: "k1", name: "R1" }, { id: "k2", name: "R2" }],
  devices: [
    { id: "d1", name: "core-sw1", rack: "R1" },
    { id: "d2", name: "PP-01", rack: "R1" },
    { id: "d3", name: "PP-01", rack: "R2" },
    { id: "d4", name: "spare", rack: "R2" },
  ],
})!;

const usedBy = (kind: DeviceDocumentUse["kind"], path: string, suggested = true, extra: Partial<DeviceDocumentUse> = {}): DeviceDocumentUse => ({
  kind,
  path,
  name: path.split(".")[0]!,
  count: 1,
  uses: [{ where: "Line 8", field: "Device tag", target: { line: 8 } }],
  suggested,
  ...extra,
});

const USAGE: DeviceUsage = {
  path: "Hall.racks.json",
  devices: [
    {
      deviceId: "d1",
      name: "core-sw1",
      rack: "R1",
      shared: false,
      documents: [
        usedBy("diagram", "Core.mmd"),
        usedBy("circuits", "Carriers.circuits.json", true, { count: 5, uses: [{ where: "Circuit EXA-100", field: "A device", target: { row: "c1", field: "aDevice" } }] }),
        usedBy("runbook", "Done.runbook.json", false),
        usedBy("racks", "Future.racks.json", false),
      ],
    },
    { deviceId: "d2", name: "PP-01", rack: "R1", shared: true, documents: [usedBy("cablemap", "Campus.cablemap.json")] },
    { deviceId: "d3", name: "PP-01", rack: "R2", shared: true, documents: [usedBy("circuits", "Carriers.circuits.json", false)] },
    { deviceId: "d4", name: "spare", rack: "R2", shared: false, documents: [] },
  ],
};

const withName = (doc: RackElevationDocument, id: string, name: string): RackElevationDocument => ({
  ...doc,
  devices: doc.devices.map((device) => (device.id === id ? { ...device, name } : device)),
});

const writes: RackElevationDocument[] = [];
const renames: unknown[] = [];
let failSave = false;

vi.mock("../src/api", () => {
  class ApiError extends Error {
    status = 0;
  }
  const calls: Record<string, (...args: never[]) => Promise<unknown>> = {
    readRackElevation: async () => ({ path: "Hall.racks.json", hash: "h0", document: DOC }),
    acquireLock: async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 }),
    releaseLock: async () => undefined,
    rackDeviceUsage: async () => USAGE,
    readRackCableUse: async () => ({ path: "Hall.racks.json", maps: [], panels: [] }),
    writeRackElevation: async (_path: never, document: never) => {
      if (failSave) throw new Error("disk full");
      writes.push(document);
      return { path: "Hall.racks.json", hash: `h${writes.length}`, mtimeMs: 1 };
    },
    renameRackDevices: async (path: never, changes: never) => {
      renames.push([path, changes]);
      return { updated: ["Core.mmd"], skippedLocked: ["Carriers.circuits.json"], skippedChanged: [], skippedInvalid: [] };
    },
  };
  return { ApiError, api: new Proxy({}, { get: (_, name: string) => calls[name] ?? (() => new Promise(() => undefined)) }) };
});

import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { RackEditor } from "../src/racks/RackEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("usedDeviceRenames", () => {
  it("finds a renamed device that other documents use", () => {
    expect(usedDeviceRenames(DOC, withName(DOC, "d1", "core-sw9"), USAGE)).toMatchObject([{ from: "core-sw1", to: "core-sw9", rack: "R1", taken: null }]);
    expect(usedDeviceRenames(DOC, withName(DOC, "d1", "spare"), USAGE)[0]).toMatchObject({ taken: "R2" });
  });

  it("does not ask about a blank name, a case change, an unused device, or a name only doubtful documents use", () => {
    for (const next of [withName(DOC, "d1", ""), withName(DOC, "d1", "CORE-SW1"), withName(DOC, "d4", "x"), withName(DOC, "d3", "PP-02")]) {
      expect(usedDeviceRenames(DOC, next, USAGE)).toEqual([]);
    }
    expect(usedDeviceRenames(DOC, withName(DOC, "d1", "x"), null)).toEqual([]);
  });

  it("does not ask when a copied row is renamed and the first row keeps the name", () => {
    const copied = { ...DOC, devices: [...DOC.devices, { ...DOC.devices[0]!, id: "d5" }] };
    expect(usedDeviceRenames(copied, withName(copied, "d5", "core-sw2"), USAGE)).toEqual([]);
  });

  it("builds the request and the message", () => {
    const list = usedDeviceRenames(DOC, withName(withName(DOC, "d1", "core-sw9"), "d2", "PP-A"), USAGE);
    expect(renameRequest(list, [new Set(["Core.mmd"]), new Set()])).toEqual([{ from: "core-sw1", to: "core-sw9", rack: "R1", paths: ["Core.mmd"] }]);
    expect(renameSummary({ updated: [], skippedLocked: ["A.mmd"], skippedChanged: ["B.mmd"], skippedInvalid: ["C.ipplan.json"] })).toBe(
      "No other document was changed. Skipped because someone is editing: A.mmd. Skipped because they changed while this ran: B.mmd. Skipped because they have a problem to fix first: C.ipplan.json.",
    );
    expect(deviceNamesKey(DOC)).not.toBe(deviceNamesKey(withName(DOC, "d1", "x")));
  });
});

describe("renaming a used device in the rack editor", () => {
  let root: Root | null = null;

  const settle = async (ms = 20) => {
    for (let i = 0; i < 4; i += 1) await act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
  };

  beforeEach(async () => {
    writes.length = 0;
    renames.length = 0;
    failSave = false;
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    localStorage.clear();
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () =>
      root?.render(
        <MemoryRouter initialEntries={["/doc?view=devices"]}>
          <CommandPaletteRoot>
            <RackEditor filePath="Hall.racks.json" onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      ),
    );
    await settle();
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  const cell = () => document.querySelector<HTMLInputElement>("[data-rack-cell='devices:d1:name']")!;
  const button = (text: string) => [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  const type = async (value: string) => {
    await act(async () => {
      cell().focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(cell(), value);
      cell().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => void cell().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await settle();
  };

  it("saves first, then renames in the checked documents and says what was skipped", async () => {
    await type("core-sw9");
    const dialog = document.querySelector(".device-rename-dialog")!;
    expect(dialog.textContent).toContain("core-sw1 is used in 4 documents");
    const boxes = [...dialog.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    expect(boxes.map((box) => box.checked)).toEqual([true, true, false, false]);
    expect(dialog.textContent).toContain("finished record");
    expect(writes).toEqual([]);
    await act(async () => boxes[3]!.click());
    await act(async () => button("Rename in 3 documents")!.click());
    await settle();
    expect(writes.at(-1)?.devices[0]?.name).toBe("core-sw9");
    expect(renames).toEqual([
      ["Hall.racks.json", [{ from: "core-sw1", to: "core-sw9", rack: "R1", paths: ["Core.mmd", "Carriers.circuits.json", "Future.racks.json"] }]],
    ]);
    expect(document.body.textContent).toContain("Skipped because someone is editing: Carriers.circuits.json.");
  });

  it("puts the old name back on Cancel, and changes only this document when asked", async () => {
    await type("core-sw9");
    await act(async () => button("Cancel")!.click());
    await settle();
    expect(cell().value).toBe("core-sw1");
    await type("core-sw9");
    await act(async () => button("Change only this rack elevation")!.click());
    await settle();
    expect(cell().value).toBe("core-sw9");
    expect(renames).toEqual([]);
  });

  it("does not touch other documents when the rack elevation does not save", async () => {
    failSave = true;
    await type("core-sw9");
    await act(async () => button("Rename in 2 documents")!.click());
    await settle();
    expect(renames).toEqual([]);
    expect(document.body.textContent).toContain("the other documents were not changed");
  });

  it("lists device uses with links in Where used", async () => {
    await act(async () => button("Where used")!.click());
    await settle();
    const table = document.querySelector("[data-testid='rack-device-uses']")!;
    const links = [...table.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    expect(links.some((href) => href?.includes("line=8"))).toBe(true);
    expect(links.some((href) => href?.includes("row=c1&field=aDevice"))).toBe(true);
    expect(table.textContent).toContain("+4 more");
    expect(table.textContent).not.toContain("spare");
  });
});
