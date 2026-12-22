/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";
import type { InspectDocuments } from "../../server/src/diagramInspect.ts";
import { blankRow, emptyIpPlan, type IpPlanVlan } from "../../server/src/ipplans/model.ts";
import { blankRow as blankRackRow, emptyRackElevation, type RackDevice } from "../../server/src/racks/model.ts";
import { InspectorPanel } from "../src/components/InspectorPanel";
import type { MenuItem } from "../src/components/LinkedDataBar";
import type { TagTarget } from "../src/lib/ipPlanLink";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SOURCE = [
  "flowchart LR",
  "  core[Core switch] --> idf1[IDF 1]",
  "  %% nerdgram:tag core>idf1#0 l1 cable:B1-07 vlan:10",
  "  %% nerdgram:tag idf1 site:HQ",
  "  %% nerdgram:tag core device:core-sw-01",
  "",
].join("\n");

const TARGETS: TagTarget[] = [
  { ref: "core", kind: "node", label: "Core switch (core)" },
  { ref: "idf1", kind: "node", label: "IDF 1 (idf1)" },
  { ref: "core>idf1#0", kind: "link", label: "core → idf1" },
];

/** Synthetic linked documents. IDs and names are made up. */
function documents(): InspectDocuments {
  const plan = emptyIpPlan("Lab plan");
  plan.vlans = [{ ...(blankRow("vlans", "v1") as IpPlanVlan), vlanId: "10", name: "Users" }];
  const map = emptyCableMap("Lab cables");
  map.runs = [{ ...blankRun("r1"), label: "B1-07", media: "OM4", length: "40 m" }];
  const racks = emptyRackElevation("Lab racks");
  racks.devices = [{ ...(blankRackRow("devices", "d1") as RackDevice), name: "core-sw-01", rack: "R01", position: "40", heightU: "2", face: "Front", status: "Active" }];
  return {
    ipPlans: [{ path: "Lab/Plan.ipplan.json", document: plan }],
    cableMaps: [{ path: "Lab/Cables.cablemap.json", document: map }],
    rackElevations: [{ path: "Lab/Racks.racks.json", document: racks }],
  };
}

describe("inspector panel", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(options: { focusTag?: number; target?: TagTarget; readOnly?: boolean; addFrom?: MenuItem[] } = {}) {
    const onSource = vi.fn();
    const onClose = vi.fn();
    const onShowInCode = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <InspectorPanel
            target={options.target ?? TARGETS[2]!}
            focusTag={options.focusTag}
            targets={TARGETS}
            source={SOURCE}
            readOnly={options.readOnly ?? false}
            documents={documents()}
            addFrom={options.addFrom ?? [{ key: "plan", label: "Add from IP plan", onSelect: () => undefined }]}
            onSource={onSource}
            onShowInCode={onShowInCode}
            onClose={onClose}
          />
        </MemoryRouter>,
      );
    });
    return { onSource, onClose, onShowInCode };
  }

  const panel = () => host?.querySelector('[data-testid="inspector"]') ?? null;
  const section = (kind: string) => host?.querySelector(`[data-testid="inspector-${kind}"]`) ?? null;
  const button = (name: string) =>
    [...(host?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((item) => item.getAttribute("aria-label") === name || item.textContent === name);

  it("shows a tagged device in Physical and opens its rack elevation", () => {
    render({ target: TARGETS[0]! });
    expect(section("physical")?.textContent).toContain("Device core-sw-01");
    expect(section("physical")?.textContent).toContain("Rack R01 · U40–U41 · Front face");
    expect(section("physical")?.textContent).toContain("Status: Active");
    const link = section("physical")?.querySelector("a");
    expect(link?.textContent).toBe("Open in rack elevation");
    expect(link?.getAttribute("href")).toBe("/tools/racks/edit/Lab/Racks.racks.json");
  });

  it("names the link and its tag key", () => {
    render();
    expect(panel()?.querySelector(".inspector-title")?.textContent).toBe("Core switch → IDF 1");
    expect(panel()?.querySelector(".inspector-ref")?.textContent).toBe("core>idf1#0");
  });

  it("shows each lens section with the linked details and an Open link", () => {
    render();
    expect(section("physical")?.textContent).toContain("Cable B1-07");
    expect(section("physical")?.textContent).toContain("OM4 · 40 m");
    expect(section("physical")?.querySelector("a")?.getAttribute("href")).toBe("/tools/cables/edit/Lab/Cables.cablemap.json");
    expect(section("physical")?.querySelector("a")?.textContent).toBe("Open in cable map");
    expect(section("switching")?.textContent).toContain("VLAN 10 · Users");
    expect(section("switching")?.querySelector("a")?.getAttribute("href")).toBe("/tools/ipplans/edit/Lab/Plan.ipplan.json");
    expect(section("routing")?.textContent).toContain("No subnet or VRF on this link.");
    expect(section("wan")?.textContent).toContain("No circuit on this link.");
  });

  it("says node for a node, and lists its tags as chips", () => {
    render({ target: TARGETS[1]! });
    expect(panel()?.querySelector(".inspector-title")?.textContent).toBe("IDF 1");
    expect(section("physical")?.textContent).toContain("No cable or device on this node.");
    expect([...(host?.querySelectorAll(".inspector-chip code") ?? [])].map((chip) => chip.textContent)).toEqual(["site:HQ"]);
  });

  it("removes a tag chip through onSource", () => {
    const { onSource } = render();
    act(() => button("Remove tag vlan:10")?.click());
    expect(onSource).toHaveBeenCalledTimes(1);
    expect(onSource.mock.calls[0]?.[0]).toContain("  %% nerdgram:tag core>idf1#0 l1 cable:B1-07\n");
  });

  it("adds typed tags through onSource and clears the box", () => {
    const { onSource } = render();
    const input = host?.querySelector<HTMLInputElement>('input[aria-label="New tag"]');
    expect(input).toBeTruthy();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "l2 uplink");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => button("Add tag")?.click());
    expect(onSource).toHaveBeenCalledTimes(1);
    expect(onSource.mock.calls[0]?.[0]).toContain("  %% nerdgram:tag core>idf1#0 l1 cable:B1-07 vlan:10 l2 uplink\n");
    expect(input?.value).toBe("");
  });

  it("disables Add tag while the box is empty", () => {
    render();
    expect(button("Add tag")?.disabled).toBe(true);
  });

  it("hides the edit controls on a read-only diagram", () => {
    render({ readOnly: true });
    expect(host?.querySelector(".inspector-chip-remove")).toBeNull();
    expect(host?.querySelector('input[aria-label="New tag"]')).toBeNull();
    expect(host?.querySelector('[data-testid="inspector-add-from"]')).toBeNull();
    expect(button("Show in code")).toBeTruthy();
  });

  it("runs Show in code and closes with the button or Escape", () => {
    const { onShowInCode, onClose } = render();
    act(() => button("Show in code")?.click());
    expect(onShowInCode).toHaveBeenCalledTimes(1);
    act(() => button("Close inspector")?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("offers Add from with the given items", () => {
    const onSelect = vi.fn();
    render({ addFrom: [{ key: "cable", label: "Add from cable map", onSelect }] });
    act(() => host?.querySelector<HTMLButtonElement>('[data-testid="inspector-add-from"] button, button[data-testid="inspector-add-from"]')?.click());
    const item = [...(host?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].find((entry) => entry.textContent === "Add from cable map");
    expect(item).toBeTruthy();
    act(() => item?.click());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("puts the cursor in the tag box for Add tag, and leaves it alone otherwise", () => {
    render({ focusTag: 1 });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("New tag");
    act(() => root?.unmount());
    host?.remove();
    render();
    expect(document.activeElement?.getAttribute("aria-label")).not.toBe("New tag");
  });
});
