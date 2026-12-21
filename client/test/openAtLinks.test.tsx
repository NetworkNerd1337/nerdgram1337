/**
 * @vitest-environment happy-dom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap, normalizeDocument } from "../../server/src/cableMap/model.ts";
import { emptyCircuitInventory, normalizeCircuitInventory } from "../../server/src/circuits/model.ts";
import { emptyIpPlan, normalizeIpPlan } from "../../server/src/ipplans/model.ts";
import { emptyRackElevation, normalizeRackElevation } from "../../server/src/racks/model.ts";
import { emptyRunbook, normalizeRunbook } from "../../server/src/runbooks/model.ts";

/** Enough rows that the last one is on a later page. */
const MANY = Array.from({ length: 70 }, (_, index) => index + 1);

const documents = {
  readRackElevation: normalizeRackElevation({
    ...emptyRackElevation("Row A"),
    fields: { tenant: "Tenant Test" },
    racks: [{ id: "k1", name: "A1", heightU: "42" }],
    devices: MANY.map((n) => ({ id: `d${n}`, rack: "A1", name: `sw-${n}`, serial: `SN-TEST-${n}` })),
  }),
  readRunbook: normalizeRunbook({
    ...emptyRunbook("Cutover"),
    fields: { riskAnalysis: "CKT-TEST-1 is down" },
    steps: MANY.map((n) => ({ id: `st${n}`, task: `Task ${n}`, owner: `Owner ${n}` })),
  }),
  readCircuitInventory: normalizeCircuitInventory({
    ...emptyCircuitInventory("WAN"),
    circuits: MANY.map((n) => ({ id: `c${n}`, circuitId: `CKT-${n}`, carrier: "Carrier A" })),
  }),
  readIpPlan: normalizeIpPlan({
    ...emptyIpPlan("Campus"),
    subnets: MANY.map((n) => ({ id: `s${n}`, prefix: `10.60.${n}.0/24`, name: `Net ${n}` })),
    vlans: [{ id: "v1", vlanId: "30", name: "USERS" }],
  }),
  readCableMap: normalizeDocument({
    ...emptyCableMap("Ring"),
    closures: [
      { id: "sc1", label: "SC-1" },
      { id: "sc2", label: "SC-2" },
    ],
  }),
};

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  // Calls these tests do not name stay pending.
  api: new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => {
      if (name in documents) return async () => ({ path: "Doc.json", hash: "abc", document: documents[name as keyof typeof documents] });
      if (name === "acquireLock") return async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 });
      if (name === "releaseLock") return async () => undefined;
      return () => new Promise(() => undefined);
    },
  }),
}));

import { CableEditor } from "../src/cable/CableEditor";
import { CircuitEditor } from "../src/circuits/CircuitEditor";
import { IpPlanEditor } from "../src/ipplans/IpPlanEditor";
import { RackEditor } from "../src/racks/RackEditor";
import { RunbookEditor } from "../src/runbooks/RunbookEditor";
import { CommandPaletteRoot } from "../src/components/CommandPalette";

const nothing = () => undefined;
let go: (to: string) => void = nothing;

function Driver() {
  const navigate = useNavigate();
  go = (to) => void navigate(to);
  return null;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("links that open a tool document on a match", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  const settle = async () => {
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
  };

  const open = async (search: string, editor: ReactNode) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[`/doc${search}`]}>
          <CommandPaletteRoot>
            <Driver />
            {editor}
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await settle();
  };

  const focused = () => (document.activeElement as HTMLElement | null)?.dataset ?? {};
  const value = () => (document.activeElement as HTMLInputElement | null)?.value;

  it("opens a rack device on its page with the matched field focused, though the document hides Serial", async () => {
    await open("?view=devices&row=d66&field=serial", <RackEditor filePath="Row.racks.json" onSaved={nothing} />);
    expect(focused().rackCell).toBe("devices:d66:serial");
    expect(value()).toBe("SN-TEST-66");
    // The column shows for this visit only. The document is not changed.
    expect(documents.readRackElevation?.hiddenColumns.devices).toContain("serial");
    await act(async () => document.getElementById("racks-tab-racks")?.click());
    expect(document.querySelector("[data-rack-cell='racks:k1:name']")).not.toBeNull();
    expect(document.querySelector("[data-rack-cell='racks:k1:serial']")).toBeNull();
  });

  it("opens a site field even when its group was closed", async () => {
    localStorage.setItem("nerdgram.racksSite.closed", JSON.stringify(["site"]));
    await open("?view=site&field=tenant", <RackEditor filePath="Row.racks.json" onSaved={nothing} />);
    expect(focused().recordField).toBe("tenant");
    expect(value()).toBe("Tenant Test");
  });

  it("opens a runbook step and a change record field", async () => {
    await open("?view=steps&row=st60&field=owner", <RunbookEditor filePath="Cut.runbook.json" onSaved={nothing} />);
    expect(focused().stepCell).toBe("st60:owner");
    await act(async () => go("/doc?view=record&field=riskAnalysis"));
    await settle();
    expect(focused().recordField).toBe("riskAnalysis");
  });

  it("opens a circuit row", async () => {
    await open("?row=c70&field=carrier", <CircuitEditor filePath="Wan.circuits.json" onSaved={nothing} />);
    expect(focused().circuitCell).toBe("c70:carrier");
  });

  it("opens a subnet on its page, then follows a link to a VLAN and a plan field", async () => {
    await open("?view=subnets&row=s69&field=name", <IpPlanEditor filePath="Campus.ipplan.json" onSaved={nothing} />);
    expect(focused().ipplanCell).toBe("subnets:s69:name");
    await act(async () => go("/doc?view=vlans&row=v1&field=name"));
    await settle();
    expect(focused().ipplanCell).toBe("vlans:v1:name");
    await act(async () => go("/doc?view=plan&field=site"));
    await settle();
    expect(focused().recordField).toBe("site");
  });

  it("clears an old filter when a link to the open document names a hidden row", async () => {
    await open("?view=devices&row=d1&field=name", <RackEditor filePath="Row.racks.json" onSaved={nothing} />);
    const filter = document.querySelector<HTMLInputElement>(".cable-toolbar input[aria-label^='Filter']")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(filter, "sw-1");
      filter.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelector("[data-rack-cell='devices:d2:name']")).toBeNull();
    await act(async () => go("/doc?view=devices&row=d2&field=name"));
    await settle();
    expect(focused().rackCell).toBe("devices:d2:name");
  });

  it("ignores a row the document no longer has", async () => {
    await open("?view=devices&row=gone&field=serial", <RackEditor filePath="Row.racks.json" onSaved={nothing} />);
    expect(document.querySelector("[data-rack-cell='devices:d1:name']")).not.toBeNull();
    expect(focused().rackCell).toBeUndefined();
  });

  it("opens a cable map on the splice point", async () => {
    await open("?splice=sc2", <CableEditor filePath="Ring.cablemap.json" draft={null} onSaved={nothing} />);
    const picked = [...document.querySelectorAll("select")].find((item) => [...item.options].some((option) => option.value === "sc2"));
    expect(picked?.value).toBe("sc2");
  });
});
