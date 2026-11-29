import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { importDiagramData } from "../src/diagramData.js";
import { clearLayerTags } from "../src/diagramLayers.js";
import { applyDiagramPatch, diagramHasLayers, diagramMetaFrom } from "../src/frontMatter.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sampleText = fs.readFileSync(path.join(root, "docs/samples/network/campus.network.json"), "utf8");

const plain = "flowchart LR\n  A[A] --> B[B]\n";
const sequence = "---\nnerdgram:\n  layers: true\n---\nsequenceDiagram\n  Alice->>Bob: Hi\n";

describe("layered flag on the diagram list", () => {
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

  it("is true only for a flowchart with layers on", () => {
    const layered = importDiagramData({
      text: sampleText,
      format: "network",
      view: "layered",
      sourceFile: "campus.network.json",
    });
    expect(layered.errors).toEqual([]);
    expect(diagramHasLayers(layered.mermaid)).toBe(true);
    expect(diagramMetaFrom("Campus.mmd", layered.mermaid).layers).toBe(true);
    expect(diagramMetaFrom("Plain.mmd", plain).layers).toBe(false);
    expect(diagramMetaFrom("Talk.mmd", sequence).layers).toBe(false);
    const cleared = applyDiagramPatch(clearLayerTags(layered.mermaid, "all").source, { layers: false });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(diagramHasLayers(cleared.source)).toBe(false);
  });

  it("returns layers on every diagram-meta and tree entry without rewriting the file", async () => {
    const api = createApp();
    const layered = importDiagramData({
      text: sampleText,
      format: "network",
      view: "layered",
      sourceFile: "campus.network.json",
    });
    const cleared = applyDiagramPatch(clearLayerTags(layered.mermaid, "all").source, { layers: false });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    const writes = [
      ["Campus.mmd", layered.mermaid],
      ["Plain.mmd", plain],
      ["Talk.mmd", sequence],
      ["Sites/Cleared.mmd", cleared.source],
    ] as const;
    for (const [filePath, content] of writes) {
      const saved = await request(api)
        .put("/api/file")
        .set("Host", HOST)
        .set("Content-Type", "application/json")
        .send({ path: filePath, content });
      expect(saved.status).toBe(200);
    }
    const before = fs.readFileSync(path.join(dir, "Campus.mmd"), "utf8");
    const listed = await request(api).get("/api/diagram-meta").set("Host", HOST);
    expect(listed.status).toBe(200);
    const diagrams = listed.body.diagrams as { path: string; layers: boolean }[];
    const byPath = new Map(diagrams.map((item) => [item.path, item.layers]));
    expect(byPath.get("Campus.mmd")).toBe(true);
    expect(byPath.get("Plain.mmd")).toBe(false);
    expect(byPath.get("Talk.mmd")).toBe(false);
    expect(byPath.get("Sites/Cleared.mmd")).toBe(false);
    expect(diagrams.every((item) => typeof item.layers === "boolean")).toBe(true);

    const tree = await request(api).get("/api/tree").set("Host", HOST);
    expect(tree.status).toBe(200);
    const files: { path: string; type: string; layers?: boolean }[] = [];
    const walk = (nodes: { path: string; type: string; layers?: boolean; children?: typeof nodes }[]) => {
      for (const node of nodes) {
        if (node.type === "file") files.push(node);
        if (node.children) walk(node.children);
      }
    };
    walk(tree.body.tree);
    expect(files.find((item) => item.path === "Campus.mmd")?.layers).toBe(true);
    expect(files.find((item) => item.path === "Plain.mmd")?.layers).toBe(false);
    expect(files.every((item) => typeof item.layers === "boolean")).toBe(true);
    expect(fs.readFileSync(path.join(dir, "Campus.mmd"), "utf8")).toBe(before);
  });
});
