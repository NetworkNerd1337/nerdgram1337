/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { IpPlanTableGrid } from "../src/ipplans/IpPlanTableGrid";
import { planVrfs } from "../src/ipplans/NextFreeSubnetDialog";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet } from "../../server/src/ipplans/model.ts";

/** A synthetic plan with documentation and private prefixes. */
function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.fields.ipv4Allocation = "10.20.0.0/16, 192.0.2.0/24";
  doc.subnets = [
    { ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "10.20.0.0/24", vrf: "CORP", name: "Users" },
    { ...(blankRow("subnets", "s2") as IpPlanSubnet), prefix: "10.20.1.0/24", vrf: "CORP", name: "Voice" },
    { ...(blankRow("subnets", "s3") as IpPlanSubnet), prefix: "10.20.0.0/24", vrf: "GUEST", name: "Guest" },
  ];
  return doc;
}

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

function field(label: string): HTMLInputElement | HTMLSelectElement {
  const found = [...document.querySelectorAll("label")].find((item) => item.textContent?.trim().startsWith(label));
  const control = found?.querySelector("input, select");
  if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLSelectElement)) throw new Error(`${label} missing`);
  return control;
}

describe("Next free subnet", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it("lists VRFs with the global table first", () => {
    expect(planVrfs(plan())).toEqual(["", "CORP", "GUEST"]);
  });

  it("finds free prefixes in the chosen block and VRF, and adds them as rows", () => {
    const doc = plan();
    const changes: IpPlanDocument[] = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(createElement(MemoryRouter, null, createElement(IpPlanTableGrid, { doc, table: "subnets", onChange: (next) => changes.push(next) })));
    });
    const open = [...host.querySelectorAll("button")].find((item) => item.textContent === "Next free subnet");
    act(() => open?.click());
    const dialog = document.querySelector(".ipplan-next-free");
    expect(dialog).not.toBeNull();
    expect((field("Parent block") as HTMLSelectElement).value).toBe("10.20.0.0/16");
    act(() => setValue(field("VRF"), "CORP"));
    act(() => setValue(field("How many"), "2"));
    const listed = () => [...document.querySelectorAll(".ipplan-next-free-list li .ipplan-mono")].map((item) => item.textContent);
    expect(listed()).toEqual(["10.20.2.0/24", "10.20.3.0/24"]);
    act(() => setValue(field("VRF"), "GUEST"));
    expect(listed()).toEqual(["10.20.1.0/24", "10.20.2.0/24"]);

    const hosts = document.querySelector<HTMLInputElement>(".ipplan-next-free-size input[type='radio']:not(:checked)");
    act(() => hosts?.click());
    act(() => setValue(field("Usable hosts"), "100"));
    expect(document.querySelector(".ipplan-next-free-size")?.textContent).toContain("A /25 holds them.");
    expect(listed()).toEqual(["10.20.1.0/25", "10.20.1.128/25"]);

    act(() => setValue(field("Parent block"), "__other__"));
    act(() => setValue(field("Block"), "10.20.0.0/25"));
    expect(document.querySelector(".ipplan-next-free-result")?.textContent).toContain("No free /25 left in 10.20.0.0/25 in VRF GUEST.");
    const confirm = [...document.querySelectorAll<HTMLButtonElement>(".ipplan-next-free button[type='submit']")][0];
    expect(confirm?.disabled).toBe(true);

    act(() => setValue(field("Block"), "10.20.4.0/23"));
    const add = document.querySelector<HTMLButtonElement>(".ipplan-next-free button[type='submit']");
    expect(add?.textContent).toBe("Add 2 subnets");
    act(() => add?.click());
    expect(changes).toHaveLength(1);
    const added = changes[0]!.subnets.slice(3);
    expect(added.map((row) => [row.prefix, row.vrf, row.status])).toEqual([
      ["10.20.4.0/25", "GUEST", "Planned"],
      ["10.20.4.128/25", "GUEST", "Planned"],
    ]);
    expect(document.querySelector(".ipplan-next-free")).toBeNull();
  });
});
