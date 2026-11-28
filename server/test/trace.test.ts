import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRouteTables } from "../src/routing/ipRoute.js";
import { edgeKey, traceLinks, traceRoute } from "../src/routing/trace.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function tables(name: string) {
  const text = fs.readFileSync(path.join(root, "docs/samples/routes", name), "utf8");
  const parsed = parseRouteTables(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.tables;
}

function idOf(name: string, label: string): string {
  const device = tables(name).devices.find((item) => item.name === label || item.id === label);
  if (device) return device.id;
  const host = tables(name).hosts.find((item) => item.ip === label);
  if (host) return host.id;
  const unknown = tables(name).unknown.find((item) => item.label.includes(label) || item.ip === label);
  if (unknown) return unknown.id;
  throw new Error(`missing ${label} in ${name}`);
}

describe("routing walk", () => {
  const ios = "cisco-ios-routes.route";

  it("delivers access-sw to dist-sw on 10.2.0.0/16 OSPF", () => {
    const traced = traceRoute(tables(ios), idOf(ios, "access-sw"), idOf(ios, "dist-sw"));
    expect(traced?.status).toBe("delivered");
    expect(traced?.hops[0]?.prefix).toBe("10.2.0.0/16");
    expect(traced?.hops[0]?.protocol).toBe("OSPF");
    expect(traced?.hops.map((hop) => hop.label)).toEqual(["access-sw", "dist-sw"]);
  });

  it("delivers core-rtr to dist-sw on the connected 10.1.0.0/30", () => {
    const traced = traceRoute(tables(ios), idOf(ios, "core-rtr"), idOf(ios, "dist-sw"));
    expect(traced?.status).toBe("delivered");
    expect(traced?.hops[0]?.prefix).toBe("10.1.0.0/30");
    expect(traced?.hops[0]?.protocol).toBe("connected");
    expect(traced?.hops.map((hop) => hop.label)).toEqual(["core-rtr", "dist-sw"]);
  });

  it("follows dist-sw's default route and stops at the unknown next hop", () => {
    const traced = traceRoute(tables(ios), idOf(ios, "dist-sw"), idOf(ios, "access-sw"));
    expect(traced?.status).toBe("unknown-next-hop");
    expect(traced?.message).toBe("Stopped at unknown next hop 192.0.2.1.");
    expect(traced?.hops.map((hop) => hop.label)).toEqual(["dist-sw", "core-rtr", "unknown next hop 192.0.2.1"]);
    expect(traced?.hops[0]?.prefix).toBe("0.0.0.0/0");
  });

  it("keeps trying a device's later addresses when an earlier one ends at an unknown next hop", () => {
    const text = `src#show ip route
L        10.0.0.1/32 is directly connected, Loopback0
O        10.9.9.9/32 [110/1] via 192.0.2.9, 00:00:01, GigabitEthernet0/0
C        10.1.0.0/30 is directly connected, GigabitEthernet0/1
L        10.1.0.1/32 is directly connected, GigabitEthernet0/1
dst#show ip route
L        10.9.9.9/32 is directly connected, Loopback0
C        10.1.0.0/30 is directly connected, GigabitEthernet0/1
L        10.1.0.2/32 is directly connected, GigabitEthernet0/1
`;
    const parsed = parseRouteTables(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const from = parsed.tables.devices.find((device) => device.name === "src")?.id ?? "";
    const to = parsed.tables.devices.find((device) => device.name === "dst")?.id ?? "";
    const traced = traceRoute(parsed.tables, from, to);
    expect(traced?.status).toBe("delivered");
    expect(traced?.address).toBe("10.1.0.2");
    expect(traced?.message).toMatch(/Delivered to dst using 10\.1\.0\.2/);
  });

  it("stops access-sw to core-rtr with no route and does not invent a link path", () => {
    const traced = traceRoute(tables(ios), idOf(ios, "access-sw"), idOf(ios, "core-rtr"));
    expect(traced?.status).toBe("no-route");
    expect(traced?.hops.map((hop) => hop.label)).toEqual(["access-sw"]);
    expect(traced?.message).toMatch(/10\.1\.0\.1/);
    expect(traced?.message).toMatch(/access-sw/);
  });

  it("ends at the host placed by ARP and MAC and names the port and VLAN", () => {
    const name = "campus-arp-mac.route";
    const traced = traceRoute(tables(name), idOf(name, "dist-sw"), idOf(name, "10.2.0.10"));
    expect(traced?.status).toBe("delivered");
    const host = traced?.hops.at(-1);
    expect(host?.label).toBe("10.2.0.10");
    expect(host?.port).toBe("Gi1/0/5");
    expect(host?.vlan).toBe("20");
  });

  it("follows every next hop that ties on the longest prefix", () => {
    const text = `a#show ip route
L        10.0.0.1/32 is directly connected, Loopback0
O        10.9.0.0/24 [110/1] via 10.1.0.2, 00:00:01, GigabitEthernet0/0
O        10.9.0.0/24 [110/1] via 10.2.0.2, 00:00:01, GigabitEthernet0/1
C        10.1.0.0/30 is directly connected, GigabitEthernet0/0
L        10.1.0.1/32 is directly connected, GigabitEthernet0/0
C        10.2.0.0/30 is directly connected, GigabitEthernet0/1
L        10.2.0.1/32 is directly connected, GigabitEthernet0/1
b#show ip route
L        10.9.0.1/32 is directly connected, Vlan9
C        10.9.0.0/24 is directly connected, Vlan9
C        10.1.0.0/30 is directly connected, GigabitEthernet0/0
L        10.1.0.2/32 is directly connected, GigabitEthernet0/0
c#show ip route
C        10.2.0.0/30 is directly connected, GigabitEthernet0/0
L        10.2.0.2/32 is directly connected, GigabitEthernet0/0
C        10.9.0.0/24 is directly connected, Vlan9
L        10.9.0.2/32 is directly connected, Vlan9
`;
    const parsed = parseRouteTables(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const from = parsed.tables.devices.find((device) => device.name === "a")?.id ?? "";
    const to = parsed.tables.devices.find((device) => device.name === "b")?.id ?? "";
    const traced = traceRoute(parsed.tables, from, to);
    const nextHops = traced?.paths.flatMap((path) => path.hops.map((hop) => hop.nextHop)).filter(Boolean);
    expect(nextHops).toEqual(expect.arrayContaining(["10.1.0.2", "10.2.0.2"]));
  });

  it("reports a loop and a hop limit", () => {
    const loop = `a#show ip route
L        10.0.0.1/32 is directly connected, Loopback0
O        10.9.9.9/32 [110/1] via 10.1.0.2, 00:00:01, GigabitEthernet0/0
C        10.1.0.0/30 is directly connected, GigabitEthernet0/0
L        10.1.0.1/32 is directly connected, GigabitEthernet0/0
b#show ip route
L        10.0.0.2/32 is directly connected, Loopback0
O        10.9.9.9/32 [110/1] via 10.1.0.1, 00:00:01, GigabitEthernet0/0
C        10.1.0.0/30 is directly connected, GigabitEthernet0/0
L        10.1.0.2/32 is directly connected, GigabitEthernet0/0
c#show ip route
L        10.9.9.9/32 is directly connected, Loopback0
`;
    const parsed = parseRouteTables(loop);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const from = parsed.tables.devices.find((device) => device.name === "a")?.id ?? "";
    const to = parsed.tables.devices.find((device) => device.name === "c")?.id ?? "";
    expect(traceRoute(parsed.tables, from, to)?.status).toBe("loop");

    const chain = `a#show ip route
L        10.1.0.1/32 is directly connected, Loopback0
O        10.9.9.9/32 [110/1] via 10.2.0.2, 00:00:01, GigabitEthernet0/0
C        10.2.0.0/30 is directly connected, GigabitEthernet0/0
L        10.2.0.1/32 is directly connected, GigabitEthernet0/0
b#show ip route
L        10.2.0.2/32 is directly connected, GigabitEthernet0/0
O        10.9.9.9/32 [110/1] via 10.3.0.2, 00:00:01, GigabitEthernet0/1
C        10.2.0.0/30 is directly connected, GigabitEthernet0/0
C        10.3.0.0/30 is directly connected, GigabitEthernet0/1
L        10.3.0.1/32 is directly connected, GigabitEthernet0/1
c#show ip route
L        10.3.0.2/32 is directly connected, GigabitEthernet0/0
O        10.9.9.9/32 [110/1] via 10.4.0.2, 00:00:01, GigabitEthernet0/1
C        10.3.0.0/30 is directly connected, GigabitEthernet0/0
C        10.4.0.0/30 is directly connected, GigabitEthernet0/1
L        10.4.0.1/32 is directly connected, GigabitEthernet0/1
d#show ip route
L        10.9.9.9/32 is directly connected, Loopback0
L        10.4.0.2/32 is directly connected, GigabitEthernet0/0
C        10.4.0.0/30 is directly connected, GigabitEthernet0/0
`;
    const long = parseRouteTables(chain);
    expect(long.ok).toBe(true);
    if (!long.ok) return;
    const start = long.tables.devices.find((device) => device.name === "a")?.id ?? "";
    const end = long.tables.devices.find((device) => device.name === "d")?.id ?? "";
    expect(traceRoute(long.tables, start, end, 2)?.status).toBe("hop-limit");
  });
});

describe("link walk", () => {
  const edges = [
    { from: "A", to: "B" },
    { from: "A", to: "C" },
    { from: "B", to: "D" },
    { from: "C", to: "D" },
  ];

  it("picks the shortest path and breaks a tie by source order", () => {
    const first = traceLinks(edges, "A", "D");
    expect(first.edges).toEqual([{ from: "A", to: "B", n: 0 }, { from: "B", to: "D", n: 0 }]);
    const later = traceLinks(
      [
        { from: "A", to: "C" },
        { from: "A", to: "B" },
        { from: "B", to: "D" },
        { from: "C", to: "D" },
      ],
      "A",
      "D",
    );
    expect(later.edges[0]).toEqual({ from: "A", to: "C", n: 0 });
  });

  it("walks a link in either direction and reports no path", () => {
    const back = traceLinks(
      [
        { from: "A", to: "B" },
        { from: "C", to: "B" },
      ],
      "A",
      "C",
    );
    expect(back.status).toBe("delivered");
    expect(back.hops.map((hop) => hop.nodeId)).toEqual(["A", "B", "C"]);
    expect(traceLinks([{ from: "A", to: "B" }], "A", "C").status).toBe("none");
    expect(traceLinks([{ from: "A", to: "B" }], "A", "C").message).toMatch(/No path/);
  });

  it("uses only the shown links", () => {
    const shown = new Set([edgeKey("A", "B", 0), edgeKey("B", "D", 0)]);
    const traced = traceLinks(
      [
        { from: "A", to: "D" },
        { from: "A", to: "B" },
        { from: "B", to: "D" },
      ],
      "A",
      "D",
      shown,
    );
    expect(traced.edges.map((edge) => edgeKey(edge.from, edge.to, edge.n))).toEqual(["A>B#0", "B>D#0"]);
  });
});
