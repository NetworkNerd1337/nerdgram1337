/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { layerChoices, parseElementTags, type LayerChoice } from "../../server/src/diagramLayers.ts";
import { ViewPicker } from "../src/components/ViewPicker";
import { countText, filterViewGroups, isFineChoice, VIEW_SUBNET_PREVIEW, viewButtonText, viewGroups, type PlanNames } from "../src/lib/viewPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SOURCE = [
  "flowchart LR",
  "  core --> idf1",
  "  core --> idf2",
  "  %% nerdgram:tag core vlan:10,20 vrf:CORP site:HQ subnet:10.20.0.0/24",
  "  %% nerdgram:tag core>idf1#0 vlan:10",
  "  %% nerdgram:tag idf1 vlan:10-11 site:HQ",
  "  %% nerdgram:tag idf2 subnet:10.20.1.0/24",
  "",
].join("\n");

/** Made-up names, as a linked plan would give them. */
const NAMES: PlanNames = { vlans: new Map([[10, "Users"], [20, "Voice"]]), subnets: new Map([["10.20.0.0/24", "Users net"]]) };

function groups(source = SOURCE, names: PlanNames | undefined = NAMES) {
  const tags = parseElementTags(source);
  return viewGroups(tags, layerChoices(tags), names);
}

describe("view picker options", () => {
  it("groups VLANs, subnets, VRFs, and sites with plan names and element counts", () => {
    const list = groups();
    expect(list.map((group) => group.id)).toEqual(["vlans", "subnets", "vrfs", "sites"]);
    expect(list[0]?.options.map((option) => [option.label, option.name, option.count])).toEqual([
      ["VLAN 10", "Users", 3],
      ["VLAN 11", "", 1],
      ["VLAN 20", "Voice", 1],
    ]);
    expect(list[1]?.options.map((option) => [option.label, option.name, option.count])).toEqual([
      ["10.20.0.0/24", "Users net", 1],
      ["10.20.1.0/24", "", 1],
    ]);
    expect(list[2]?.options.map((option) => [option.key, option.count])).toEqual([["vrf:CORP", 1]]);
    expect(list[3]?.options.map((option) => [option.key, option.count])).toEqual([["site:HQ", 2]]);
  });

  it("leaves out empty groups", () => {
    expect(groups("flowchart LR\n  a --> b\n  %% nerdgram:tag a l1 vrf:X\n").map((group) => group.id)).toEqual(["vrfs"]);
  });

  it("filters by label, plan name, or group, every word, case ignored", () => {
    expect(filterViewGroups(groups(), "users").flatMap((group) => group.options.map((option) => option.label))).toEqual(["VLAN 10", "10.20.0.0/24"]);
    expect(filterViewGroups(groups(), "vlan voice").flatMap((group) => group.options.map((option) => option.label))).toEqual(["VLAN 20"]);
    expect(filterViewGroups(groups(), "sites").flatMap((group) => group.options.map((option) => option.label))).toEqual(["Site HQ"]);
    expect(filterViewGroups(groups(), "nothing-here")).toEqual([]);
  });

  it("names the view in effect on the button", () => {
    expect(viewButtonText({ kind: "vlan", id: 10 }, groups())).toBe("VLAN 10 · Users");
    expect(viewButtonText({ kind: "site", name: "HQ" }, groups())).toBe("Site HQ");
    expect(viewButtonText({ kind: "layer", id: "l2" }, groups())).toBe("Lens view");
  });

  it("knows the finer kinds and counts elements", () => {
    expect(isFineChoice({ kind: "subnet", prefix: "10.0.0.0/8" })).toBe(true);
    expect(isFineChoice({ kind: "all" })).toBe(false);
    expect(countText(1)).toBe("1 element");
    expect(countText(4)).toBe("4 elements");
  });
});

describe("view picker", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(current: LayerChoice = { kind: "all" }, source = SOURCE) {
    const onPick = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root?.render(<ViewPicker groups={groups(source)} current={current} lensName="Switching" onPick={onPick} />));
    return onPick;
  }

  const button = () => host?.querySelector<HTMLButtonElement>('[data-testid="view-picker"]') ?? null;
  const search = () => host?.querySelector<HTMLInputElement>('input[aria-label="Find a view"]') ?? null;
  const options = () => [...(host?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  const type = (value: string) =>
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(search(), value);
      search()?.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const key = (name: string) => act(() => search()?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })));

  it("shows the view in effect and opens a list with the search box focused", () => {
    render({ kind: "vlan", id: 10 });
    expect(button()?.getAttribute("aria-label")).toBe("View: VLAN 10 · Users");
    act(() => button()?.click());
    expect(document.activeElement).toBe(search());
    expect(options()[0]?.textContent).toContain("Lens view");
    expect(options()[0]?.textContent).toContain("Switching");
    expect(options().find((option) => option.classList.contains("is-current"))?.textContent).toContain("VLAN 10");
    expect(options().find((option) => option.textContent?.includes("VLAN 10"))?.textContent).toContain("3 elements");
  });

  it("filters while typing and picks with the arrow keys and Enter", () => {
    const onPick = render();
    act(() => button()?.click());
    type("voice");
    expect(options().map((option) => option.textContent)).toEqual(["VLAN 20Voice1 element"]);
    key("Enter");
    expect(onPick).toHaveBeenCalledWith({ kind: "vlan", id: 20 });
    expect(search()).toBeNull();

    act(() => button()?.click());
    key("ArrowDown");
    key("ArrowDown");
    expect(options()[2]?.getAttribute("aria-selected")).toBe("true");
    key("ArrowUp");
    key("Enter");
    expect(onPick).toHaveBeenLastCalledWith({ kind: "vlan", id: 10 });
  });

  it("goes back to the lens view with the first row", () => {
    const onPick = render({ kind: "site", name: "HQ" });
    act(() => button()?.click());
    act(() => options()[0]?.click());
    expect(onPick).toHaveBeenCalledWith(null);
  });

  it("says when nothing matches", () => {
    render();
    act(() => button()?.click());
    type("zzz");
    expect(options()).toHaveLength(0);
    expect(host?.textContent).toContain("No view matches “zzz”.");
  });

  it("shows the first subnets and a row that expands the rest", () => {
    const extra = Array.from({ length: VIEW_SUBNET_PREVIEW + 3 }, (_, index) => `  %% nerdgram:tag n${index} subnet:10.9.${index}.0/24`).join("\n");
    render({ kind: "all" }, `flowchart LR\n  a --> b\n${extra}\n`);
    act(() => button()?.click());
    expect(options().filter((option) => option.textContent?.includes("10.9."))).toHaveLength(VIEW_SUBNET_PREVIEW);
    const more = [...(host?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((item) => item.textContent === "+ 3 more");
    act(() => more?.click());
    expect(options().filter((option) => option.textContent?.includes("10.9."))).toHaveLength(VIEW_SUBNET_PREVIEW + 3);
  });

  it("closes on Escape", () => {
    render();
    act(() => button()?.click());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(search()).toBeNull();
  });
});
