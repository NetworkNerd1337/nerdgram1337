import { api } from "../api";
import { SITE_LINK_INFO, siteLinkKind, type SiteLinkKind } from "../../../server/src/sites/model.ts";
import type { TreeNode } from "../types";
import { displayName, parentPath } from "./paths";

/** A library document a site package can link. */
export type SiteDocumentChoice = {
  path: string;
  kind: SiteLinkKind;
  name: string;
  /** Text the search also looks in, such as tags and site names. */
  search: string[];
};

function diagramPaths(nodes: readonly TreeNode[]): string[] {
  return nodes.flatMap((node) => (node.type === "file" ? [node.path] : diagramPaths(node.children ?? [])));
}

/** Every document in the library that a package can link, in path order. */
export async function listSiteDocuments(): Promise<SiteDocumentChoice[]> {
  const [tree, meta, maps, racks, inventories, plans, runbooks] = await Promise.all([
    api.tree(),
    api.diagramMeta().catch(() => ({ diagrams: [] })),
    api.listCableMaps(),
    api.listRackElevations(),
    api.listCircuitInventories(),
    api.listIpPlans(),
    api.listRunbooks(),
  ]);
  const details = new Map(meta.diagrams.map((item) => [item.path, item]));
  const out: SiteDocumentChoice[] = diagramPaths(tree.tree)
    .filter((path) => siteLinkKind(path) === "diagrams")
    .map((path) => {
      const found = details.get(path);
      return { path, kind: "diagrams", name: found?.title?.trim() || displayName(path), search: found?.tags ?? [] };
    });
  const add = (kind: SiteLinkKind, items: readonly { path: string; name: string; tags?: string[] }[], more: (index: number) => string[] = () => []) => {
    items.forEach((item, index) =>
      out.push({ path: item.path, kind, name: item.name.trim() || displayName(item.path), search: [...(item.tags ?? []), ...more(index)] }),
    );
  };
  add("cablemaps", maps.maps);
  add("racks", racks.elevations, (index) => [racks.elevations[index]!.site]);
  add("circuits", inventories.inventories);
  add("ipplans", plans.plans);
  add("runbooks", runbooks.runbooks);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** The folders that hold these documents, and the folders above them. */
export function siteDocumentFolders(items: readonly SiteDocumentChoice[]): string[] {
  const folders = new Set<string>();
  for (const item of items) {
    for (let folder = parentPath(item.path); folder; folder = parentPath(folder)) folders.add(folder);
  }
  return [...folders].sort((a, b) => a.localeCompare(b));
}

/** Documents that fit the search words, the folder with its subfolders, and the type. */
export function filterSiteDocuments(
  items: readonly SiteDocumentChoice[],
  filter: { query: string; folder: string; kind: SiteLinkKind | "" },
): SiteDocumentChoice[] {
  const words = filter.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (filter.kind && item.kind !== filter.kind) return false;
    if (filter.folder && !item.path.startsWith(`${filter.folder}/`)) return false;
    if (words.length === 0) return true;
    const text = [item.name, item.path, SITE_LINK_INFO[item.kind].one, ...item.search].join("\n").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
