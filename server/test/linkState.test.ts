import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importDiagramData } from "../src/diagramData.js";
import { buildRouteDiagram } from "../src/routing/ipRoute.js";
import { looksLikeBgpLs, looksLikeOspfDatabase, readLinkState } from "../src/routing/linkState.js";
import { traceLinkState } from "../src/routing/trace.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function sample(name: string): string {
  return fs.readFileSync(path.join(root, "docs/samples/routes", name), "utf8");
}

function read(name: string) {
  const parsed = readLinkState(sample(name));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed;
}

function router(name: string, label: string): string {
  const found = read(name).graph.routers.find((item) => item.label === label);
  if (!found) throw new Error(`missing ${label}`);
  return found.id;
}

describe("OSPF and BGP-LS readers", () => {
  const ios = sample("cisco-ios-routes.route");

  it("leaves show ip route on the existing reader", () => {
    expect(looksLikeOspfDatabase(ios)).toBe(false);
    expect(looksLikeBgpLs(ios)).toBe(false);
    const diagram = buildRouteDiagram(ios);
    expect(diagram.errors).toEqual([]);
    expect(diagram.nodes.map((node) => node.label)).toContain("core-rtr");
  });

  it("draws a single-area OSPF database with a broadcast segment", () => {
    const parsed = read("ospf-single.route");
    const labels = parsed.diagram.nodes.map((node) => node.label);
    expect(labels).toEqual(expect.arrayContaining(["core-rtr", "dist-rtr", "edge-rtr", "10.0.13.1", "10.1.1.0/24"]));
    expect(labels.filter((label) => label === "10.0.13.1")).toHaveLength(1);
    expect(labels).not.toContain("10.0.13.0/24");
    expect(parsed.diagram.edges.some((edge) => edge.label.includes("cost 10") && edge.label.includes("area 0"))).toBe(true);
    const traced = traceLinkState(parsed.graph, router("ospf-single.route", "core-rtr"), router("ospf-single.route", "edge-rtr"));
    expect(traced.status).toBe("delivered");
    expect(traced.cost).toBe(1);
    expect(traced.message).toMatch(/Link-state SPF from costs/);
    expect(traced.message).toMatch(/not ACLs, PBR, NAT/);
    expect(traced.hops.map((hop) => hop.label)).toEqual(["core-rtr", "10.0.13.1", "edge-rtr"]);
  });

  it("traces inter-area, external, and equal-cost OSPF paths", () => {
    const parsed = read("ospf-multi.route");
    expect(parsed.diagram.warnings.some((warning) => /sequence numbers/.test(warning.message))).toBe(true);
    const core = router("ospf-multi.route", "core-rtr");
    const area = router("ospf-multi.route", "area1-rtr");
    const prefix = parsed.graph.prefixes.find((item) => item.prefix === "10.8.0.0/16" && item.nodeId);
    expect(prefix?.nodeId).toBeTruthy();
    const intoArea = traceLinkState(parsed.graph, core, prefix?.nodeId ?? "");
    expect(parsed.diagram.nodes.filter((node) => node.label === "10.8.0.0/16")).toHaveLength(1);
    expect(parsed.diagram.edges.some((edge) => edge.label.includes("inter-area"))).toBe(true);
    expect(intoArea.status).toBe("delivered");
    expect(intoArea.cost).toBe(15);
    expect(intoArea.hops.map((hop) => hop.label)).toEqual(["core-rtr", "abr-rtr", "area1-rtr"]);
    const summaryOnly = readLinkState(sample("ospf-multi.route").replace(/Router Link States \(Area 1\)[\s\S]*?Summary Net Link States/ , "Summary Net Link States"));
    expect(summaryOnly.ok).toBe(true);
    if (!summaryOnly.ok) return;
    const summary = summaryOnly.graph.prefixes.find((item) => item.prefix === "10.8.0.0/16" && item.kind === "summary" && item.nodeId);
    const stopped = traceLinkState(summaryOnly.graph, summaryOnly.graph.routers.find((item) => item.label === "core-rtr")?.id ?? "", summary?.nodeId ?? "");
    expect(stopped.status).toBe("partial");
    expect(stopped.cost).toBe(30);
    expect(stopped.message).toMatch(/destination area is not in this paste/);
    const external = parsed.graph.prefixes.find((item) => item.prefix === "198.51.100.0/24");
    const outside = traceLinkState(parsed.graph, core, external?.nodeId ?? "");
    expect(outside.status).toBe("partial");
    expect(outside.message).toMatch(/ASBR/);
    expect(outside.hops.at(-1)?.label).toBe("asbr-rtr");
  });

  it("reports an unreachable OSPF destination instead of guessing", () => {
    const text = `${sample("ospf-single.route")}
lonely-rtr#show ip ospf database router

            OSPF Router with ID (10.9.9.9) (Process ID 1)

                Router Link States (Area 0)

  LS age: 1
  LS Type: Router Links
  Link State ID: 10.9.9.9
  Advertising Router: 10.9.9.9
  LS Seq Number: 80000001
  Checksum: 0x9
  Length: 24
  Number of Links: 0
`;
    const parsed = readLinkState(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const lonely = parsed.graph.routers.find((item) => item.label === "lonely-rtr");
    const traced = traceLinkState(parsed.graph, routerId(parsed.graph, "core-rtr"), lonely?.id ?? "");
    expect(traced.status).toBe("no-route");
    expect(traced.message).toMatch(/No link-state path/);
    expect(traced.hops).toEqual([]);
  });

  it("names the line when an OSPF LSA never finishes", () => {
    const parsed = readLinkState("core-rtr#show ip ospf database router\nLS Type: Router Links\nLS age: 1\n");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toMatch(/Line \d+/);
  });

  it("reads NerdGram BGP-LS JSON and lists equal-cost paths", () => {
    const parsed = read("bgp-ls.json");
    expect(parsed.diagram.nodes.map((node) => node.label)).toEqual(expect.arrayContaining(["core-rtr", "dist-rtr", "edge-rtr"]));
    const core = router("bgp-ls.json", "core-rtr");
    const dist = router("bgp-ls.json", "dist-rtr");
    const alternate = {
      ...parsed.graph,
      links: parsed.graph.links.map((link) =>
        link.from === core && link.to === dist ? { ...link, cost: 20 } : link.from === dist && link.to === core ? { ...link, cost: 20 } : link,
      ),
    };
    const traced = traceLinkState(alternate, core, dist);
    expect(traced.status).toBe("delivered");
    expect(traced.cost).toBe(20);
    expect(traced.paths.length).toBeGreaterThan(1);
    expect(traced.message).toMatch(/equal-cost paths/);
    const imported = importDiagramData({ text: sample("bgp-ls.json"), format: "route" });
    expect(imported.errors).toEqual([]);
    expect(imported.source.routeReader).toBe("bgp-ls");
    expect(imported.source.format).toBe("route");
  });

  it("reads GoBGP BGP-LS JSON and refuses a partial document", () => {
    const parsed = read("bgp-ls-gobgp.json");
    expect(parsed.diagram.edges.some((edge) => edge.label.includes("cost 10"))).toBe(true);
    const missing = readLinkState('{"format":"bgp-ls","nodes":[],"links":[]}');
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.error).toMatch(/missing nodes and links/);
    const bad = readLinkState('{"format":"bgp-ls"');
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.error).toMatch(/could not be parsed/);
  });

  it("recognizes bare IOS-XR BGP-LS lines and ignores other pastes", () => {
    const bare = `Node: 10.0.0.1 name core-rtr
Link: 10.0.0.1 -> 10.0.0.2 metric 10
Prefix: 10.1.0.0/24 node 10.0.0.1
Node: 10.0.0.2 name dist-rtr
`;
    expect(looksLikeBgpLs(bare)).toBe(true);
    const parsed = readLinkState(bare);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.diagram.nodes.map((node) => node.label)).toEqual(expect.arrayContaining(["core-rtr", "dist-rtr", "10.1.0.0/24"]));
    const imported = importDiagramData({ text: bare });
    expect(imported.format).toBe("route");
    expect(imported.source.routeReader).toBe("bgp-ls");
    expect(looksLikeBgpLs(sample("cisco-ios-routes.route"))).toBe(false);
    expect(looksLikeBgpLs(sample("ospf-single.route"))).toBe(false);
    expect(looksLikeBgpLs(sample("campus-arp-mac.arpmac"))).toBe(false);
    expect(looksLikeBgpLs(fs.readFileSync(path.join(root, "docs/samples/neighbors/cisco-ios-cdp.cdp"), "utf8"))).toBe(false);
  });

  it("auto-detects OSPF and keeps the 2,000 node limit", () => {
    const imported = importDiagramData({ text: sample("ospf-single.route") });
    expect(imported.format).toBe("route");
    expect(imported.source.routeReader).toBe("ospf");
    expect(imported.errors).toEqual([]);
    const nodes = Array.from({ length: 2001 }, (_, index) => ({ id: `10.0.${Math.floor(index / 250)}.${index % 250}`, name: `r${index}` }));
    const huge = readLinkState(JSON.stringify({ format: "bgp-ls", nodes, links: [] }));
    expect(huge.ok).toBe(false);
    if (huge.ok) return;
    expect(huge.error).toMatch(/2000 nodes/);
  });
});

function routerId(graph: { routers: { id: string; label: string }[] }, label: string): string {
  return graph.routers.find((item) => item.label === label)?.id ?? "";
}
