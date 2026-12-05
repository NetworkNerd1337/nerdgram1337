import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { modelFromRouting } from "../src/routingTopology.js";

const sample = (name: string) => fs.readFileSync(path.resolve("..", "docs/samples/routes", name), "utf8");

const ONE = `edge-rtr#show ip route
Codes: L - local, C - connected, S - static, B - BGP, O - OSPF
C        10.1.0.0/24 is directly connected, GigabitEthernet0/0
L        10.1.0.1/32 is directly connected, GigabitEthernet0/0
O        10.8.0.0/16 [110/2] via 10.1.0.2, 00:01:02, GigabitEthernet0/0
B        198.51.100.0/24 [20/0] via 192.0.2.1, 00:01:00
S*       0.0.0.0/0 [1/0] via 192.0.2.1
`;

describe("routing topology", () => {
  it("draws one routing table as a hub with unknown next hops and an upstream cloud", () => {
    const built = modelFromRouting(ONE);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const names = built.model.devices.map((device) => device.name);
    expect(names).toContain("edge-rtr");
    expect(names).toContain("10.1.0.0/24");
    expect(names).toContain("10.1.0.2");
    expect(names).toContain("192.0.2.1");
    expect(names).toContain("Upstream");
    expect(names).toContain("1 prefixes");
    const unknown = built.model.devices.filter((device) => device.unknown);
    expect(unknown.map((device) => device.name).sort()).toEqual(["10.1.0.2", "192.0.2.1"]);
    expect(built.model.summary).toBe("Route tables for 1 of 3 routers seen");
    const toUnknown = built.model.links.filter((link) => unknown.some((device) => device.id === link.localDevice || device.id === link.remoteDevice));
    expect(toUnknown.every((link) => link.note === "Seen from one side")).toBe(true);
  });

  it("merges a next hop that is another pasted router and keeps a one-sided route", () => {
    const built = modelFromRouting(sample("cisco-ios-routes.route"));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.model.devices.filter((device) => device.capabilityClass === "router").map((device) => device.name).sort()).toEqual([
      "access-sw",
      "core-rtr",
      "dist-sw",
    ]);
    expect(built.model.devices.some((device) => device.unknown)).toBe(true);
    const core = built.model.devices.find((device) => device.name === "core-rtr");
    const dist = built.model.devices.find((device) => device.name === "dist-sw");
    const access = built.model.devices.find((device) => device.name === "access-sw");
    expect(core && dist && access).toBeTruthy();
    const between = built.model.links.find(
      (link) =>
        core &&
        dist &&
        [link.localDevice, link.remoteDevice].sort().join() === [core.id, dist.id].sort().join(),
    );
    expect(between?.note).toBeUndefined();
    const oneSided = built.model.links.find(
      (link) =>
        access &&
        dist &&
        [link.localDevice, link.remoteDevice].sort().join() === [access.id, dist.id].sort().join(),
    );
    expect(oneSided?.note).toBe("Seen from one side");
    expect(built.model.summary).toMatch(/^Route tables for 3 of \d+ routers seen$/);
  });

  it("marks an OSPF neighbor with no LSA as unknown and reports area coverage", () => {
    const text = sample("ospf-single.route").replace(
      "Number of Links: 2",
      `Number of Links: 3

    Link connected to: another Router (point-to-point)
     (Link ID) Neighboring Router ID: 10.0.0.9
     (Link Data) Router Interface address: 10.9.0.1
      Number of TOS metrics: 0
       TOS 0 Metrics: 5`,
    );
    const built = modelFromRouting(text);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const unknown = built.model.devices.filter((device) => device.unknown);
    expect(unknown).toHaveLength(1);
    expect(unknown[0]?.managementIp).toBe("10.0.0.9");
    expect(built.model.summary).toBe("OSPF area 0 partial");
    expect(built.model.devices.some((device) => device.name === "10.1.1.0/24")).toBe(true);
  });

  it("reports a complete OSPF area and an upstream cloud for an external prefix", () => {
    const built = modelFromRouting(sample("ospf-multi.route"));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.model.summary).toMatch(/OSPF area 0 complete/);
    expect(built.model.devices.some((device) => device.capability.includes("ASBR"))).toBe(true);
    expect(built.model.devices.some((device) => device.capability.includes("ABR"))).toBe(true);
    expect(built.model.devices.some((device) => device.name === "Upstream")).toBe(true);
  });

  it("draws BGP-LS and keeps a link endpoint that has no node record", () => {
    const value = JSON.parse(sample("bgp-ls.json")) as { links: { from: string; to: string; igpMetric: number }[] };
    value.links.push({ from: "10.0.0.1", to: "10.0.0.9", igpMetric: 20 });
    const built = modelFromRouting(JSON.stringify(value));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.model.summary).toBe("BGP-LS for 3 of 4 routers seen");
    expect(built.model.devices.some((device) => device.unknown && device.managementIp === "10.0.0.9")).toBe(true);
    expect(built.model.kind).toBe("routing");
  });
});
