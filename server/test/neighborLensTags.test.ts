import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { importDiagramData, readDataSource, renderRefresh, type ImportResult } from "../src/diagramData.js";
import { parseElementTags } from "../src/diagramLayers.js";
import { lintDiagram } from "../src/diagramLint.js";
import { addElementTags } from "../src/diagramTags.js";
import { makeTempDataDir } from "./helpers.js";

const lldp = `core-rtr#show lldp neighbors detail
------------------------------------------------
Local Intf: Gi0/0/1
Port id: Gi1/0/48
System Name: dist-sw
System Description: Example switch software
System Capabilities: B,R
Enabled Capabilities: B,R
------------------------------------------------
Local Intf: Gi0/0/2
Port id: Gi0/0/0
System Name: edge-fw
System Description: Example firewall software
System Capabilities: R
Enabled Capabilities: R
------------------------------------------------
Local Intf: Gi0/0/3
Port id: eth0
System Name: lab-host
System Description: Example host
`;

const cdp = `core-sw#show cdp neighbors detail
-------------------------
Device ID: dist-sw
Platform: example 48-port,  Capabilities: Switch IGMP
Interface: GigabitEthernet1/0/1,  Port ID (outgoing port): GigabitEthernet1/0/48
-------------------------
Device ID: wan-rtr
Platform: example router,  Capabilities: Router Switch IGMP
Interface: GigabitEthernet1/0/2,  Port ID (outgoing port): GigabitEthernet0/0/1
-------------------------
Device ID: wan-rtr
Platform: example router,  Capabilities: Router Switch IGMP
Interface: GigabitEthernet1/0/3,  Port ID (outgoing port): GigabitEthernet0/0/2
`;

type Tagged = { nodes: Record<string, string[]>; links: Record<string, string[]> };

/** Tags by device label, and by "label>label" for links, read back from the Mermaid text. */
function tagsByLabel(result: ImportResult): Tagged {
  const parsed = parseElementTags(result.mermaid);
  const labelOf = new Map(result.model.nodes.map((node) => [node.id, node.label]));
  const nodes: Record<string, string[]> = {};
  for (const node of result.model.nodes) nodes[node.label] = [...(parsed.nodes.get(node.id) ?? [])].sort();
  const links: Record<string, string[]> = {};
  const seen = new Map<string, number>();
  for (const edge of result.model.edges) {
    const pair = `${edge.source}>${edge.target}`;
    const index = seen.get(pair) ?? 0;
    seen.set(pair, index + 1);
    const key = `${labelOf.get(edge.source)}>${labelOf.get(edge.target)}#${index}`;
    links[key] = [...(parsed.links.get(`${pair}#${index}`) ?? [])].sort();
  }
  return { nodes, links };
}

describe("lens tags for CDP and LLDP", () => {
  it("tags LLDP devices and links from capabilities and turns layers on", () => {
    const result = importDiagramData({ text: lldp, format: "lldp", title: "Core", lensTags: true });
    expect(result.errors).toEqual([]);
    const tagged = tagsByLabel(result);
    expect(tagged.nodes).toEqual({
      "core-rtr": ["l1"],
      "dist-sw": ["l1", "l2", "l3"],
      "edge-fw": ["l1", "l3"],
      "lab-host": ["l1"],
    });
    expect(tagged.links).toEqual({
      "core-rtr>dist-sw#0": ["l1", "l2", "l3"],
      "core-rtr>edge-fw#0": ["l1", "l3"],
      "core-rtr>lab-host#0": ["l1"],
    });
    expect(result.mermaid).toMatch(/^\s*layers: true$/m);
    expect(result.source.lensTags).toBe(true);
    expect(readDataSource(result.mermaid)?.lensTags).toBe(true);
    expect(lintDiagram(result.mermaid)).toEqual([]);
  });

  it("tags CDP parallel links one by one", () => {
    const result = importDiagramData({ text: cdp, format: "cdp", lensTags: true });
    expect(result.errors).toEqual([]);
    const tagged = tagsByLabel(result);
    expect(tagged.nodes).toEqual({
      "core-sw": ["l1"],
      "dist-sw": ["l1", "l2"],
      "wan-rtr": ["l1", "l2", "l3"],
    });
    expect(tagged.links).toEqual({
      "core-sw>dist-sw#0": ["l1", "l2"],
      "core-sw>wan-rtr#0": ["l1", "l2", "l3"],
      "core-sw>wan-rtr#1": ["l1", "l2", "l3"],
    });
  });

  it("learns the local device's capability from another device's report", () => {
    const both = `${cdp}
dist-sw#show cdp neighbors detail
-------------------------
Device ID: core-sw
Platform: example core,  Capabilities: Switch
Interface: GigabitEthernet1/0/48,  Port ID (outgoing port): GigabitEthernet1/0/1
`;
    const result = importDiagramData({ text: both, format: "cdp", lensTags: true });
    expect(result.errors).toEqual([]);
    expect(tagsByLabel(result).nodes["core-sw"]).toEqual(["l1", "l2"]);
  });

  it("writes no tags or layers without the option", () => {
    const result = importDiagramData({ text: lldp, format: "lldp" });
    expect(result.errors).toEqual([]);
    expect(result.mermaid).not.toContain("nerdgram:tag");
    expect(result.mermaid).not.toMatch(/^\s*layers: true$/m);
    expect(result.source.lensTags).toBeUndefined();
    expect(readDataSource(result.mermaid)?.lensTags).toBeUndefined();
  });

  it("ignores the option for other formats", () => {
    const csv = "Local Device,Local Port,Remote Device,Remote Port\nCore,Gi0/1,Edge,Gi0/2\n";
    const result = importDiagramData({ text: csv, lensTags: true });
    expect(result.errors).toEqual([]);
    expect(result.mermaid).not.toContain("nerdgram:tag");
    expect(result.source.lensTags).toBeUndefined();
  });

  it("refresh writes the tags again and keeps tags a person added", () => {
    const first = importDiagramData({ text: lldp, format: "lldp", lensTags: true });
    const ids = new Map(first.model.nodes.map((node) => [node.label, node.id]));
    const dist = ids.get("dist-sw") ?? "";
    const host = ids.get("lab-host") ?? "";
    const core = ids.get("core-rtr") ?? "";
    let edited = addElementTags(first.mermaid, dist, ["site:north"]).source;
    edited = addElementTags(edited, host, ["lab"]).source;
    edited = addElementTags(edited, `${core}>${host}#0`, ["temp"]).source;
    expect(edited).toContain("l1 l2 l3 site:north");

    const changed = lldp.replace("System Capabilities: R\nEnabled Capabilities: R", "System Capabilities: B\nEnabled Capabilities: B").replace(
      /Local Intf: Gi0\/0\/3[\s\S]*$/,
      "",
    );
    const next = importDiagramData({ text: changed, format: "lldp", lensTags: true });
    const config = readDataSource(edited);
    expect(config?.lensTags).toBe(true);
    const refreshed = renderRefresh(edited, next.model, { ...next.source, ...config, lensTags: config?.lensTags });
    const tags = parseElementTags(refreshed);
    expect([...(tags.nodes.get(dist) ?? [])].sort()).toEqual(["l1", "l2", "l3", "site:north"]);
    expect([...(tags.nodes.get(ids.get("edge-fw") ?? "") ?? [])].sort()).toEqual(["l1", "l2"]);
    expect(tags.nodes.has(host)).toBe(false);
    expect(refreshed).not.toContain("temp");
    expect(refreshed).not.toMatch(/nerdgram:tag \S+ lab$/m);
    expect(refreshed.match(/site:north/g)).toHaveLength(1);
    expect(lintDiagram(refreshed)).toEqual([]);
  });
});

describe("lens tags through the API", () => {
  let dir = "";
  let cleanup = async () => {};
  const HOST = "127.0.0.1:8787";
  const json = { Host: HOST, "Content-Type": "application/json" };

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  function app() {
    return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
  }

  it("generates with lensTags and refreshes from the stored file with the tags", async () => {
    const server = app();
    const created = await request(server)
      .post("/api/generate")
      .set(json)
      .send({ text: cdp, format: "cdp", path: "Network/Core.mmd", lensTags: true });
    expect(created.status).toBe(201);
    const diagram = await fs.readFile(path.join(dir, "Network", "Core.mmd"), "utf8");
    expect(diagram).toContain("lensTags: true");
    expect(diagram).toMatch(/^\s*layers: true$/m);
    expect(diagram).toMatch(/nerdgram:tag \S+ l1 l2 l3$/m);

    const refreshed = await request(server).post("/api/generate/refresh").set(json).send({ path: "Network/Core.mmd" });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.mermaid).toMatch(/nerdgram:tag \S+ l1 l2 l3$/m);
    expect(refreshed.body.mermaid).toContain("lensTags: true");
  });

  it("rejects a lensTags value that is not a boolean", async () => {
    const response = await request(app())
      .post("/api/generate")
      .set(json)
      .send({ text: cdp, format: "cdp", path: "Network/Core.mmd", lensTags: "yes" });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/lensTags must be a boolean/);
  });
});
