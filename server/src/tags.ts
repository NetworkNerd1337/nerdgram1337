import { listCableMaps } from "./cableMap/store.js";
import { listCircuitInventories } from "./circuits/store.js";
import { listRunbooks } from "./runbooks/store.js";
import { listRackElevations } from "./racks/store.js";
import { listIpPlans } from "./ipplans/store.js";
import { listSites } from "./sites/store.js";
import { parseDiagram } from "./frontMatter.js";
import { buildTree, readFile, skippedUnreadable, type TreeNode } from "./fsStore.js";
import type { UnreadableDiagram } from "./readError.js";

/**
 * Distinct tags in the workspace, with how many diagrams use each spelling.
 * `.meta` (including trash) is skipped by `buildTree`. The same spelling on
 * one diagram counts once. `Firewall` and `firewall` stay two tags, because
 * the stored text is the identity. The list is cached until a file's path or
 * modification time changes. Nothing is written to disk.
 */

export type WorkspaceTag = {
  tag: string;
  count: number;
  diagrams: number;
  cableMaps: number;
  circuitInventories: number;
  runbooks: number;
  rackElevations: number;
  ipPlans: number;
};

let cache: { key: string; tags: WorkspaceTag[] } | null = null;

export function clearWorkspaceTagCache(): void {
  cache = null;
}

function flattenFiles(nodes: TreeNode[]): TreeNode[] {
  const files: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "folder") {
      if (node.children) files.push(...flattenFiles(node.children));
    } else {
      files.push(node);
    }
  }
  return files;
}

export async function listWorkspaceTags(): Promise<{ tags: WorkspaceTag[]; unreadable: UnreadableDiagram[] }> {
  const files = flattenFiles(await buildTree());
  const maps = await listCableMaps();
  const inventories = await listCircuitInventories();
  const runbooks = await listRunbooks();
  const rackDocs = await listRackElevations();
  const ipPlanDocs = await listIpPlans();
  const siteDocs = await listSites();
  const key = [
    ...files.map((file) => `${file.path}\0${file.mtimeMs ?? 0}`),
    ...maps.map((map) => `cable:${map.path}\0${map.mtimeMs}`),
    ...inventories.map((inventory) => `circuits:${inventory.path}\0${inventory.mtimeMs}`),
    ...runbooks.map((runbook) => `runbook:${runbook.path}\0${runbook.mtimeMs}`),
    ...rackDocs.map((item) => `racks:${item.path}\0${item.mtimeMs}`),
    ...ipPlanDocs.map((item) => `ipplan:${item.path}\0${item.mtimeMs}`),
    ...siteDocs.map((item) => `site:${item.path}\0${item.mtimeMs}`),
  ].join("\n");
  if (cache?.key === key) return { tags: cache.tags, unreadable: [] };
  const unreadable: UnreadableDiagram[] = [];
  const counts = new Map<
    string,
    { diagrams: number; cableMaps: number; circuitInventories: number; runbooks: number; rackElevations: number; ipPlans: number; sites: number }
  >();
  const addTag = (
    tag: string,
    seen: Set<string>,
    kind: "diagrams" | "cableMaps" | "circuitInventories" | "runbooks" | "rackElevations" | "ipPlans" | "sites",
  ) => {
    const text = tag.trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    const current = counts.get(text) ?? { diagrams: 0, cableMaps: 0, circuitInventories: 0, runbooks: 0, rackElevations: 0, ipPlans: 0, sites: 0 };
    current[kind] += 1;
    counts.set(text, current);
  };
  for (const file of files) {
    let content: string;
    try {
      content = (await readFile(file.path)).content;
    } catch (err) {
      const skipped = skippedUnreadable(file.path, err);
      if (!skipped) throw err;
      unreadable.push(skipped);
      continue;
    }
    const seen = new Set<string>();
    for (const tag of parseDiagram(content).tags) addTag(tag, seen, "diagrams");
  }
  for (const map of maps) {
    const seen = new Set<string>();
    for (const tag of map.tags) addTag(tag, seen, "cableMaps");
  }
  for (const inventory of inventories) {
    const seen = new Set<string>();
    for (const tag of inventory.tags) addTag(tag, seen, "circuitInventories");
  }
  for (const runbook of runbooks) {
    const seen = new Set<string>();
    for (const tag of runbook.tags) addTag(tag, seen, "runbooks");
  }
  for (const item of rackDocs) {
    const seen = new Set<string>();
    for (const tag of item.tags) addTag(tag, seen, "rackElevations");
  }
  for (const item of ipPlanDocs) {
    const seen = new Set<string>();
    for (const tag of item.tags) addTag(tag, seen, "ipPlans");
  }
  for (const item of siteDocs) {
    const seen = new Set<string>();
    for (const tag of item.tags) addTag(tag, seen, "sites");
  }
  const tags = [...counts.entries()]
    .map(([tag, parts]) => ({
      tag,
      count: parts.diagrams + parts.cableMaps + parts.circuitInventories + parts.runbooks + parts.rackElevations + parts.ipPlans + parts.sites,
      ...parts,
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, undefined, { sensitivity: "base" }));
  if (unreadable.length === 0 && cache?.key === key) return { tags: cache.tags, unreadable };
  if (unreadable.length === 0) cache = { key, tags };
  return { tags, unreadable };
}
