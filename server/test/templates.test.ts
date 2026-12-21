import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MERMAID_THEMES, parseDiagram } from "../src/frontMatter.js";
import { getDataRoot } from "../src/paths.js";
import { lintDiagram } from "../src/diagramLint.js";
import { resolveUnder } from "../src/storage.js";
import { getTemplatesRoot, listTemplates, readTemplate } from "../src/templates.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";

const SHIPPED = [
  { id: "network-topology", title: "Network topology", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "forest" },
  { id: "home-lab", title: "Home lab", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "neo" },
  { id: "dc-hub-spoke-dci", title: "Dual-datacenter hub-and-spoke", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "forest" },
  { id: "dc-breakout-east-west", title: "Datacenter east-west breakout", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "neo" },
  { id: "campus-three-tier", title: "Three-tier campus", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "neo" },
  { id: "branch-collapsed-core", title: "Collapsed-core branch", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "neutral" },
  { id: "sdwan-enterprise", title: "Enterprise SD-WAN", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "classic" },
  { id: "bgp-multihoming", title: "Dual-ISP BGP", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "classic-dark" },
  { id: "oob-management", title: "Out-of-band management", category: "Network", group: "Topologies", diagramType: "Flowchart", theme: "base" },
  { id: "cloud-azure-network", title: "Azure hub-and-spoke network", category: "Internet & Cloud", diagramType: "Flowchart", theme: "classic" },
  { id: "cloud-aws-network", title: "AWS transit network", category: "Internet & Cloud", diagramType: "Flowchart", theme: "neutral" },
  { id: "cloud-gcp-network", title: "GCP shared VPC network", category: "Internet & Cloud", diagramType: "Flowchart", theme: "forest" },
  { id: "firewall-policy", title: "Firewall rule policy", category: "Security", diagramType: "Flowchart", theme: "neutral" },
  { id: "rack-elevation", title: "Rack elevation", category: "Data Center", diagramType: "Block", theme: "redux" },
  { id: "flowchart-starter", title: "Flowchart starter", category: "Software", diagramType: "Flowchart", theme: "classic-dark" },
  { id: "sequence-starter", title: "Sequence starter", category: "Software", diagramType: "Sequence", theme: "classic" },
  { id: "physical-security", title: "Physical security system", category: "Security", diagramType: "Flowchart", theme: "neutral" },
  { id: "it-ot-segmentation", title: "IT and OT segmentation", category: "Security", diagramType: "Flowchart", theme: "forest" },
  { id: "electric-coop-scada", title: "Electric cooperative SCADA", category: "OT & Industrial", diagramType: "Flowchart", theme: "base" },
  { id: "water-treatment-plant", title: "Water treatment plant", category: "OT & Industrial", diagramType: "Flowchart", theme: "neo" },
  { id: "oil-refinery-network", title: "Oil refinery network", category: "OT & Industrial", diagramType: "Flowchart", theme: "classic-dark" },
  { id: "mindmap-project-planning", title: "Project planning map", category: "Operations & Planning", diagramType: "Flowchart", theme: "classic" },
  { id: "mindmap-network-refresh", title: "Network refresh map", category: "Operations & Planning", diagramType: "Flowchart", theme: "forest" },
  { id: "mindmap-incident-postmortem", title: "Incident postmortem map", category: "Operations & Planning", diagramType: "Flowchart", theme: "neutral" },
  { id: "packet-ipv4-header", title: "IPv4 header layout", category: "Network", group: "Protocols & specifications", diagramType: "Packet", theme: "neutral" },
  { id: "packet-tcp-header", title: "TCP header layout", category: "Network", group: "Protocols & specifications", diagramType: "Packet", theme: "classic" },
  { id: "packet-vxlan-header", title: "VXLAN header layout", category: "Network", group: "Protocols & specifications", diagramType: "Packet", theme: "neo" },
  { id: "requirements-network-design", title: "Network design requirements", category: "Network", group: "Protocols & specifications", diagramType: "Requirement", theme: "neutral" },
  { id: "railroad-acl-entry", title: "ACL entry syntax", category: "Network", group: "Protocols & specifications", diagramType: "Railroad", theme: "classic" },
  { id: "railroad-ipv4-prefix", title: "IPv4 prefix grammar", category: "Network", group: "Protocols & specifications", diagramType: "Railroad", theme: "neutral" },
  { id: "gantt-network-rollout", title: "Network rollout schedule", category: "Project Planning", group: "Schedules & Boards", diagramType: "Gantt", theme: "neo" },
  { id: "kanban-network-ops", title: "Network ops board", category: "Project Planning", group: "Schedules & Boards", diagramType: "Kanban", theme: "neutral" },
  { id: "timeline-site-buildout", title: "Site build-out timeline", category: "Project Planning", group: "Schedules & Boards", diagramType: "Timeline", theme: "forest" },
  { id: "mindmap-site-survey", title: "Site survey mindmap", category: "Project Planning", group: "Trees & Brainstorming", diagramType: "Mindmap", theme: "neo" },
  { id: "treemap-project-budget", title: "Project budget treemap", category: "Project Planning", group: "Trees & Brainstorming", diagramType: "Treemap", theme: "classic" },
  { id: "treeview-automation-repo", title: "Automation repo tree", category: "Project Planning", group: "Trees & Brainstorming", diagramType: "Tree view", theme: "neutral" },
  { id: "journey-new-hire-access", title: "New hire access journey", category: "Workflows", group: "Specialized Flows", diagramType: "Journey", theme: "neo" },
  { id: "eventmodeling-port-request", title: "Switch port request", category: "Workflows", group: "Specialized Flows", diagramType: "Event modeling", theme: "neutral" },
  { id: "agentflow-noc-triage", title: "NOC alert triage agent", category: "Workflows", group: "Specialized Flows", diagramType: "Agentflow", theme: "neo" },
  { id: "json-device-record", title: "Device record data card", category: "Workflows", group: "Data & Metadata", diagramType: "JSON", theme: "neutral" },
  { id: "yaml-automation-inventory", title: "Automation inventory card", category: "Workflows", group: "Data & Metadata", diagramType: "YAML", theme: "classic" },
  { id: "gitgraph-config-release", title: "Config change branches", category: "Workflows", group: "Data & Metadata", diagramType: "Git graph", theme: "neo" },
  { id: "info-diagnostics", title: "Renderer diagnostics", category: "Workflows", group: "Data & Metadata", diagramType: "Info", theme: "neutral" },
  { id: "pie-traffic-mix", title: "WAN traffic mix", category: "Data, Analytics & Frameworks", group: "Charts & Flows", diagramType: "Pie", theme: "neo" },
  { id: "xychart-link-utilization", title: "Link utilization chart", category: "Data, Analytics & Frameworks", group: "Charts & Flows", diagramType: "XY chart", theme: "classic" },
  { id: "radar-platform-comparison", title: "Platform comparison radar", category: "Data, Analytics & Frameworks", group: "Charts & Flows", diagramType: "Radar", theme: "neutral" },
  { id: "quadrant-risk-priority", title: "Risk priority matrix", category: "Data, Analytics & Frameworks", group: "Charts & Flows", diagramType: "Quadrant", theme: "neo" },
  { id: "sankey-traffic-flow", title: "Traffic flow Sankey", category: "Data, Analytics & Frameworks", group: "Charts & Flows", diagramType: "Sankey", theme: "classic" },
  { id: "venn-netdevops-skills", title: "NetDevOps skills Venn", category: "Data, Analytics & Frameworks", group: "Analysis Models", diagramType: "Venn", theme: "neo" },
  { id: "ishikawa-packet-loss", title: "Packet loss fishbone", category: "Data, Analytics & Frameworks", group: "Analysis Models", diagramType: "Ishikawa", theme: "neutral" },
  { id: "wardley-network-services", title: "Network services Wardley map", category: "Data, Analytics & Frameworks", group: "Analysis Models", diagramType: "Wardley map", theme: "classic" },
  { id: "cynefin-incident-response", title: "Incident response Cynefin", category: "Data, Analytics & Frameworks", group: "Analysis Models", diagramType: "Cynefin", theme: "neutral" },
  { id: "agentflow-rag-assistant", title: "RAG support assistant", category: "AI & ML", group: "Agents & Pipelines", diagramType: "Agentflow", theme: "neo" },
  { id: "agentflow-multi-agent-research", title: "Multi-agent change research", category: "AI & ML", group: "Agents & Pipelines", diagramType: "Agentflow", theme: "neo" },
  { id: "mlops-pipeline", title: "MLOps training pipeline", category: "AI & ML", group: "Agents & Pipelines", diagramType: "Flowchart", theme: "neutral" },
  { id: "sequence-llm-tool-call", title: "LLM tool call sequence", category: "AI & ML", group: "Agents & Pipelines", diagramType: "Sequence", theme: "classic" },
  { id: "neuralnet-cnn-classifier", title: "CNN image classifier", category: "AI & ML", group: "Model Architectures", diagramType: "Flowchart", theme: "neutral" },
  { id: "neuralnet-transformer-block", title: "Transformer encoder block", category: "AI & ML", group: "Model Architectures", diagramType: "Flowchart", theme: "neo" },
  { id: "neuralnet-lstm-forecaster", title: "LSTM traffic forecaster", category: "AI & ML", group: "Model Architectures", diagramType: "Flowchart", theme: "forest" },
  { id: "radar-llm-benchmarks", title: "Model benchmark radar", category: "AI & ML", group: "Evaluation & Data", diagramType: "Radar", theme: "classic" },
  { id: "xychart-training-loss", title: "Training loss curve", category: "AI & ML", group: "Evaluation & Data", diagramType: "XY chart", theme: "classic" },
  { id: "xychart-inference-latency", title: "Inference latency by batch size", category: "AI & ML", group: "Evaluation & Data", diagramType: "XY chart", theme: "neo" },
  { id: "quadrant-ai-use-cases", title: "AI use case matrix", category: "AI & ML", group: "Evaluation & Data", diagramType: "Quadrant", theme: "neo" },
  { id: "sankey-model-routing", title: "Model routing and token flow", category: "AI & ML", group: "Evaluation & Data", diagramType: "Sankey", theme: "classic" },
  { id: "treemap-training-data-mix", title: "Training data mix treemap", category: "AI & ML", group: "Evaluation & Data", diagramType: "Treemap", theme: "classic" },
] as const;

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

function isDocumentationAddress(ip: string): boolean {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const a = parts[0] ?? -1;
  const b = parts[1] ?? -1;
  const c = parts[2] ?? -1;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

describe("bundled templates", () => {
  it("keeps templates outside the data directory", () => {
    const templatesRoot = getTemplatesRoot();
    expect(path.basename(templatesRoot)).toBe("templates");
    const dataRoot = getDataRoot();
    const relative = path.relative(dataRoot, templatesRoot);
    expect(relative.startsWith("..") || path.isAbsolute(relative)).toBe(true);
  });

  it("lists the six starters in order with front matter, and rejects traversal", async () => {
    const api = app();
    const listed = await request(api).get("/api/templates").set("Host", HOST);
    expect(listed.status).toBe(200);
    const templates = listed.body.templates as {
      id: string;
      title: string;
      description: string;
      tags: string[];
      category: string;
      group: string;
      theme: string;
      diagramType: string;
      cacheKey: string;
      malformed: boolean;
      source: string;
    }[];
    expect(templates.length).toBeGreaterThanOrEqual(SHIPPED.length);
    expect(templates.every((item) => item.origin === "builtin")).toBe(true);
    const categories = templates.map((item) => item.category);
    const order = [
      "Network",
      "Software",
      "Internet & Cloud",
      "Security",
      "OT & Industrial",
      "Data Center",
      "Operations & Planning",
      "Project Planning",
      "Workflows",
      "Data, Analytics & Frameworks",
      "AI & ML",
    ];
    const ranks = categories.map((name) => order.indexOf(name));
    expect(ranks.every((rank) => rank >= 0)).toBe(true);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(templates.filter((item) => item.category === "Network").map((item) => item.id)).toEqual([
      "network-topology",
      "home-lab",
      "dc-hub-spoke-dci",
      "dc-breakout-east-west",
      "campus-three-tier",
      "branch-collapsed-core",
      "sdwan-enterprise",
      "bgp-multihoming",
      "oob-management",
      "packet-ipv4-header",
      "packet-tcp-header",
      "packet-vxlan-header",
      "requirements-network-design",
      "railroad-acl-entry",
      "railroad-ipv4-prefix",
    ]);
    expect(new Set(templates.filter((item) => item.category === "Network").map((item) => item.group))).toEqual(
      new Set(["Topologies", "Protocols & specifications"]),
    );
    expect(templates.filter((item) => item.category === "Software").every((item) => item.group === "")).toBe(true);
    for (const [category, groups] of [
      ["Project Planning", ["Schedules & Boards", "Trees & Brainstorming"]],
      ["Workflows", ["Specialized Flows", "Data & Metadata"]],
      ["Data, Analytics & Frameworks", ["Charts & Flows", "Analysis Models"]],
      ["AI & ML", ["Agents & Pipelines", "Model Architectures", "Evaluation & Data"]],
    ] as const) {
      const inside = templates.filter((item) => item.category === category);
      expect(inside.length, category).toBeGreaterThanOrEqual(6);
      const seen = inside.map((item) => item.group).filter((group, index, all) => all.indexOf(group) === index);
      expect(seen, category).toEqual([...groups]);
    }
    expect(templates.filter((item) => item.category === "AI & ML").map((item) => item.id)).toEqual([
      "agentflow-rag-assistant",
      "agentflow-multi-agent-research",
      "mlops-pipeline",
      "sequence-llm-tool-call",
      "neuralnet-cnn-classifier",
      "neuralnet-transformer-block",
      "neuralnet-lstm-forecaster",
      "radar-llm-benchmarks",
      "xychart-training-loss",
      "xychart-inference-latency",
      "quadrant-ai-use-cases",
      "sankey-model-routing",
      "treemap-training-data-mix",
    ]);
    expect(templates.filter((item) => item.category === "Internet & Cloud").map((item) => item.id)).toEqual([
      "wan-topology",
      "internet-edge",
      "cloud-vpc",
      "cloud-azure-network",
      "cloud-aws-network",
      "cloud-gcp-network",
      "hybrid-cloud",
      "site-to-site-vpn",
    ]);
    expect(templates.filter((item) => item.category === "Security").map((item) => item.id)).toEqual([
      "firewall-policy",
      "zero-trust-access",
      "incident-response",
      "network-segmentation",
      "physical-security",
      "it-ot-segmentation",
    ]);
    expect(templates.filter((item) => item.category === "OT & Industrial").map((item) => item.id)).toEqual([
      "purdue-model",
      "scada-communications",
      "remote-site-cellular",
      "electric-coop-scada",
      "water-treatment-plant",
      "oil-refinery-network",
    ]);
    expect(templates.filter((item) => item.category === "Operations & Planning").map((item) => item.id)).toEqual([
      "change-window",
      "migration-plan",
      "change-request",
      "team-task-board",
      "brainstorm",
      "mindmap-project-planning",
      "mindmap-network-refresh",
      "mindmap-incident-postmortem",
    ]);
    for (const id of ["mindmap-project-planning", "mindmap-network-refresh", "mindmap-incident-postmortem"]) {
      const item = templates.find((entry) => entry.id === id);
      expect(item?.diagramType).toBe("Flowchart");
      expect(item?.source).toContain("((");
      expect(item?.source).not.toMatch(/^\s*mindmap\b/m);
    }

    for (const expected of SHIPPED) {
      const item = templates.find((entry) => entry.id === expected.id);
      expect(item?.title).toBe(expected.title);
      expect(item?.category).toBe(expected.category);
      expect(item?.group).toBe("group" in expected ? expected.group : "");
      expect(item?.diagramType).toBe(expected.diagramType);
      expect(item?.theme).toBe(expected.theme);
      expect(MERMAID_THEMES).toContain(item?.theme);
      expect(item?.description.length).toBeGreaterThan(10);
      expect(item?.tags.length).toBeGreaterThan(0);
      expect(item?.malformed).toBe(false);
      expect(item?.cacheKey).toMatch(/^[0-9a-f]+:\d+$/);
      const parsed = parseDiagram(item?.source ?? "");
      expect(parsed.malformed).toBe(false);
      expect(parsed.title).toBe(expected.title);
      expect(parsed.category).toBe(expected.category);
      expect(parsed.theme).toBe(expected.theme);
      expect(item?.source.startsWith("---\n")).toBe(true);

      const addresses = item?.source.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [];
      for (const address of addresses) {
        expect(isDocumentationAddress(address), `${expected.id} ${address}`).toBe(true);
      }
      expect(item?.source).not.toMatch(/\.(com|net|org|io)\b/i);

      const detail = await request(api).get(`/api/templates/${expected.id}`).set("Host", HOST);
      expect(detail.status).toBe(200);
      expect(detail.body.source).toBe(item?.source);
      expect(detail.body.id).toBe(expected.id);
    }

    for (const id of ["../package", "..", ".hidden", "network-topology.mmd", "a/b", "%2e%2e"]) {
      const blocked = await request(api).get(`/api/templates/${encodeURIComponent(id)}`).set("Host", HOST);
      expect(blocked.status).toBeGreaterThanOrEqual(400);
      expect(blocked.status).toBeLessThan(500);
      expect(blocked.body.source).toBeUndefined();
    }
    const missing = await request(api).get("/api/templates/not-a-template").set("Host", HOST);
    expect(missing.status).toBe(404);
  });
});

describe("template directory rules", () => {
  it("ignores hidden names, spaces, and symlinks that leave the directory", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-templates-"));
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), "nerdgram-outside-"));
    try {
      const extra = `---
title: Extra sample
nerdgram:
  description: A dropped-in template
  category: Extra
  tags:
    - extra
---
flowchart TD
  A-->B
`;
      await fs.writeFile(path.join(root, "extra-sample.mmd"), extra, "utf8");
      await fs.writeFile(path.join(root, "Bad Name.mmd"), "flowchart TD\n  A-->B\n", "utf8");
      await fs.writeFile(path.join(root, ".hidden.mmd"), "flowchart TD\n  A-->B\n", "utf8");
      await fs.mkdir(path.join(root, "nested"));
      await fs.writeFile(path.join(root, "nested", "inside.mmd"), "flowchart TD\n  A-->B\n", "utf8");
      await fs.writeFile(path.join(outside, "secret.mmd"), "flowchart TD\n  secret-sentinel\n", "utf8");
      await fs.symlink(path.join(outside, "secret.mmd"), path.join(root, "secret.mmd"));

      const listed = await listTemplates(root);
      expect(listed.map((item) => item.id)).toEqual(["extra-sample"]);
      expect(listed[0]?.title).toBe("Extra sample");
      expect(listed[0]?.category).toBe("Extra");
      expect(listed[0]?.source.includes("secret-sentinel")).toBe(false);

      await expect(readTemplate("secret", root)).rejects.toMatchObject({ status: 400, code: "invalid" });
      await expect(readTemplate("../secret", root)).rejects.toMatchObject({ status: 400 });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
      await fs.rm(outside, { recursive: true, force: true });
    }
  });
});

describe("create a diagram from a template", () => {
  let dir = "";
  let cleanup = async () => {};

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  async function useTemplate(id: string, body: { name?: string; folder?: string } = {}) {
    return request(app())
      .post(`/api/templates/${id}/use`)
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send(body);
  }

  it("copies each starter into the data dir without changing the bundled file", async () => {
    const originals = new Map<string, string>();
    for (const item of SHIPPED) {
      originals.set(
        item.id,
        await fs.readFile(path.join(getTemplatesRoot(), `${item.id}.mmd`), "utf8"),
      );
    }

    for (const item of SHIPPED) {
      const created = await useTemplate(item.id, { name: item.title, folder: "" });
      expect(created.status).toBe(201);
      expect(created.body.templateId).toBe(item.id);
      expect(created.body.path).toBe(`${item.title}.mmd`);
      const written = await fs.readFile(path.join(dir, created.body.path), "utf8");
      expect(written).toBe(originals.get(item.id));
      const parsed = parseDiagram(written);
      expect(parsed.title).toBe(item.title);
      expect(parsed.malformed).toBe(false);
    }

    for (const [id, source] of originals) {
      const again = await fs.readFile(path.join(getTemplatesRoot(), `${id}.mmd`), "utf8");
      expect(again).toBe(source);
    }

    const found = await request(app())
      .get("/api/search")
      .query({ q: "campus access path" })
      .set("Host", HOST);
    expect(found.status).toBe(200);
    expect(found.body.hits.some((hit: { path: string }) => hit.path === "Network topology.mmd")).toBe(
      true,
    );
  });

  it("suffixes a taken name and does not overwrite", async () => {
    const sentinel = "flowchart TD\n  Keep[sentinel]\n";
    await fs.writeFile(path.join(dir, "Network topology.mmd"), sentinel, "utf8");
    await fs.writeFile(path.join(dir, "Network topology 2.mmd"), sentinel, "utf8");

    const created = await useTemplate("network-topology", { name: "Network topology" });
    expect(created.status).toBe(201);
    expect(created.body.path).toBe("Network topology 3.mmd");
    expect(await fs.readFile(path.join(dir, "Network topology.mmd"), "utf8")).toBe(sentinel);
    expect(await fs.readFile(path.join(dir, "Network topology 2.mmd"), "utf8")).toBe(sentinel);
    const copy = await fs.readFile(path.join(dir, "Network topology 3.mmd"), "utf8");
    expect(copy).not.toBe(sentinel);
    expect(copy).toContain("title: Network topology");

    const again = await useTemplate("network-topology", { name: "Network topology.mmd" });
    expect(again.status).toBe(201);
    expect(again.body.path).toBe("Network topology 4.mmd");
  });

  it("writes into an existing folder, including one with a space", async () => {
    await fs.mkdir(path.join(dir, "Server Room"));
    const created = await useTemplate("home-lab", { name: "Lab map", folder: "Server Room" });
    expect(created.status).toBe(201);
    expect(created.body.path).toBe("Server Room/Lab map.mmd");
    const written = await fs.readFile(path.join(dir, "Server Room", "Lab map.mmd"), "utf8");
    expect(written).toContain("flowchart TB");
    expect(written).toContain("title: Home lab");
  });

  it("refuses a missing folder, a file used as a folder, dot paths, and path traversal", async () => {
    await fs.writeFile(path.join(dir, "NotAFolder.mmd"), "flowchart TD\n  A-->B\n", "utf8");
    const cases: { name?: string; folder?: string }[] = [
      { name: "Ok", folder: "Missing" },
      { name: "Ok", folder: "NotAFolder.mmd" },
      { name: "Ok", folder: ".meta" },
      { name: "Ok", folder: "notes/.hidden" },
      { name: "Ok", folder: "../outside" },
      { name: ".secret", folder: "" },
      { name: "../Welcome.mmd", folder: "" },
      { name: "nested/name", folder: "" },
    ];
    for (const body of cases) {
      const refused = await useTemplate("flowchart-starter", body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
      expect(refused.body.code).toBe("invalid");
    }
    const names = await fs.readdir(dir);
    expect(names).toEqual(["NotAFolder.mmd"]);
    const sentinel = await fs.readFile(path.join(dir, "NotAFolder.mmd"), "utf8");
    expect(sentinel).toBe("flowchart TD\n  A-->B\n");
  });

  it("rejects a non-JSON body and a cross-origin create", async () => {
    const api = app();
    const text = await request(api)
      .post("/api/templates/flowchart-starter/use")
      .set("Host", HOST)
      .set("Content-Type", "text/plain")
      .send("name=Stolen");
    expect(text.status).toBe(415);

    const cross = await request(api)
      .post("/api/templates/flowchart-starter/use")
      .set("Host", HOST)
      .set("Origin", "https://evil.example")
      .set("Sec-Fetch-Site", "cross-site")
      .set("Content-Type", "application/json")
      .send({ name: "Stolen", folder: "" });
    expect(cross.status).toBe(403);

    const escaped = await request(api)
      .put("/api/file")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ path: "../templates/flowchart-starter.mmd", content: "flowchart TD\n  Hacked\n" });
    expect(escaped.status).toBe(400);
    const bundled = await fs.readFile(path.join(getTemplatesRoot(), "flowchart-starter.mmd"), "utf8");
    expect(bundled).toContain("title: Flowchart starter");
    expect(bundled).not.toContain("Hacked");
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it("rejects a name or folder that is not a string", async () => {
    const api = app();
    const badName = await request(api)
      .post("/api/templates/flowchart-starter/use")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ name: 12, folder: "" });
    expect(badName.status).toBe(400);
    const badFolder = await request(api)
      .post("/api/templates/flowchart-starter/use")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ name: "Ok", folder: 4 });
    expect(badFolder.status).toBe(400);
  });
});

describe("user templates", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  const source = `---
title: Site sketch
nerdgram:
  description: A sketch
  tags:
    - lab
  category: Network
  group: Topologies
---
flowchart LR
  A[One] --> B[Two]
`;

  it("creates, updates, renames, and deletes only user templates", async () => {
    const api = app();
    const created = await request(api)
      .post("/api/templates")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ content: source, name: "Site sketch" });
    expect(created.status).toBe(201);
    expect(created.body.origin).toBe("user");
    expect(created.body.category).toBe("User created");
    expect(created.body.group).toBe("");
    expect(created.body.source).toContain("category: User created");
    expect(created.body.source).toContain("A[One] --> B[Two]");

    const clash = await request(api)
      .post("/api/templates")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ content: source, name: "Site sketch" });
    expect(clash.status).toBe(409);

    const replaced = await request(api)
      .post("/api/templates")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ content: source, name: "Site sketch", replace: true });
    expect(replaced.status).toBe(201);

    const saved = await request(api)
      .put(`/api/templates/${created.body.id}`)
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ content: source.replace("Two", "Three"), category: "Security" });
    expect(saved.status).toBe(200);
    expect(saved.body.category).toBe("User created");
    expect(saved.body.source).toContain("Three");

    const renamed = await request(api)
      .post(`/api/templates/${created.body.id}/rename`)
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ name: "Site plan" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.title).toBe("Site plan");
    expect(renamed.body.origin).toBe("user");

    const listed = await request(api).get("/api/templates").set("Host", HOST);
    expect(listed.body.templates.some((item: { id: string; origin: string }) => item.id === renamed.body.id && item.origin === "user")).toBe(true);

    const builtin = await request(api)
      .put("/api/templates/network-topology")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ content: source });
    expect(builtin.status).toBe(403);
    const builtinDelete = await request(api)
      .delete("/api/templates/firewall-policy")
      .set("Host", HOST)
      .set("Content-Type", "application/json");
    expect(builtinDelete.status).toBe(403);
    const builtinRename = await request(api)
      .post("/api/templates/home-lab/rename")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ name: "Nope" });
    expect(builtinRename.status).toBe(403);

    const removed = await request(api)
      .delete(`/api/templates/${renamed.body.id}`)
      .set("Host", HOST)
      .set("Content-Type", "application/json");
    expect(removed.status).toBe(204);
    const gone = await request(api).get(`/api/templates/${renamed.body.id}`).set("Host", HOST);
    expect(gone.status).toBe(404);
  });

  it("turns a dashed name into the same id as before", async () => {
    const api = app();
    const created = await request(api)
      .post("/api/templates")
      .set("Host", HOST)
      .set("Content-Type", "application/json")
      .send({ content: source, name: "--Lab--" });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe("lab");
  });

  it("rejects template ids that would leave .templates", async () => {
    const api = app();
    const dataRoot = getDataRoot();
    const outside = path.dirname(dataRoot);
    const ids = ["../evil", "a/../../b", "..", "a\\b", "%2e%2e", "x\u0000"];
    for (const id of ids) {
      const created = await request(api)
        .post("/api/templates")
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .send({ content: source, id, name: "Nope" });
      expect(created.status, `create ${JSON.stringify(id)}`).toBe(400);

      const encoded = encodeURIComponent(id);
      const saved = await request(api)
        .put(`/api/templates/${encoded}`)
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .send({ content: source });
      expect(saved.status, `save ${JSON.stringify(id)}`).toBe(400);

      const renamed = await request(api)
        .post(`/api/templates/${encoded}/rename`)
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .send({ id, name: "Nope" });
      expect(renamed.status, `rename ${JSON.stringify(id)}`).toBe(400);

      const removed = await request(api)
        .delete(`/api/templates/${encoded}`)
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .send({});
      expect(removed.status, `delete ${JSON.stringify(id)}`).toBe(400);
    }

    const walked: string[] = [];
    const walk = async (current: string) => {
      const entries = await fs.readdir(current, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) await walk(full);
        else walked.push(path.relative(dataRoot, full));
      }
    };
    await walk(dataRoot);
    expect(walked.every((rel) => rel.startsWith(`.templates${path.sep}`) || rel.startsWith(".templates/"))).toBe(true);
    await expect(fs.stat(path.join(outside, "evil.mmd"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(path.join(outside, "b.mmd"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("keeps every shipped template free of diagram-check warnings", async () => {
    const listed = await listTemplates();
    expect(listed.length).toBeGreaterThan(6);
    for (const template of listed) {
      const hits = lintDiagram(template.source);
      expect(hits, template.id).toEqual([]);
    }
  });
});

describe("resolveUnder", () => {
  const root = path.join(os.tmpdir(), "nerdgram-resolve-under");

  it("accepts one file name and rejects a name that leaves the directory", () => {
    expect(resolveUnder(root, "lab.mmd")).toBe(path.resolve(root, "lab.mmd"));
    for (const name of ["..", "nested/name.mmd", "/etc/passwd"]) {
      expect(() => resolveUnder(root, name), name).toThrowError(expect.objectContaining({ status: 400, code: "invalid" }));
    }
  });
});

describe("rack block templates (#920)", () => {
  it("use the Mermaid 13 block keyword", async () => {
    const { fileURLToPath } = await import("node:url");
    for (const name of ["rack-elevation.mmd", "server-storage-rack.mmd"]) {
      const text = await fs.readFile(fileURLToPath(new URL(`../../templates/${name}`, import.meta.url)), "utf8");
      expect(text).toMatch(/^block$/m);
      expect(text).not.toMatch(/block-beta/);
    }
  });
});
