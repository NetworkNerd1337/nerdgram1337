/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { IpPlanTableGrid } from "../src/ipplans/IpPlanTableGrid";
import { approveOverlaps, subnetOverlaps } from "../../server/src/ipplans/grid.ts";
import { blankRow, emptyIpPlan, type IpPlanSubnet } from "../../server/src/ipplans/model.ts";
import type { SubnetOverlap } from "../../server/src/ipplans/grid.ts";

describe("allowed overlaps in the subnet grid", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it("marks both rows, names the other prefix, and offers Revoke", () => {
    let doc = emptyIpPlan("Lab");
    doc.subnets = [
      { ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "192.0.2.0/24", name: "Users" },
      { ...(blankRow("subnets", "s2") as IpPlanSubnet), prefix: "192.0.2.128/25", name: "Lab" },
      { ...(blankRow("subnets", "s3") as IpPlanSubnet), prefix: "198.51.100.0/24", name: "Servers" },
    ];
    doc = approveOverlaps(doc, subnetOverlaps(doc), "Migration window", new Date("2026-12-01T00:00:00Z"));
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const revoked: SubnetOverlap[] = [];
    act(() => {
      root?.render(createElement(MemoryRouter, null, createElement(IpPlanTableGrid, { doc, table: "subnets", onChange: () => undefined, onRevokeOverlap: (overlap) => revoked.push(overlap) })));
    });
    const marked = host.querySelectorAll("tr.ipplan-row-overlap-approved");
    expect(marked).toHaveLength(2);
    const badges = [...host.querySelectorAll(".ipplan-overlap-badge")].map((badge) => badge.textContent);
    expect(badges).toEqual(["Overlap allowed · 192.0.2.128/25", "Overlap allowed · 192.0.2.0/24"]);
    expect(host.querySelector(".ipplan-overlap-badge")?.getAttribute("title")).toContain("Migration window");
    const revoke = host.querySelector("button[aria-label='Revoke the overlap approval for 192.0.2.0/24 and 192.0.2.128/25']");
    if (!(revoke instanceof HTMLButtonElement)) throw new Error("Revoke missing");
    act(() => revoke.click());
    expect(revoked).toHaveLength(1);
  });
});
