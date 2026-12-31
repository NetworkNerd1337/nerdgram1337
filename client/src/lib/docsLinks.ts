/**
 * One map from a screen to the documentation it should open.
 * The dashboard is the only page that opens the index.
 * Every target is a file that ships with this version of the app.
 */
export const PAGE_DOCS = {
  dashboard: "docs/README.md",
  settings: "docs/configuration.md#settings",
  templates: "docs/features.md#template-gallery",
  templatePresent: "docs/features.md#template-gallery",
  editor: "docs/features.md#editor-at-a-glance",
  newDiagram: "docs/features.md#new-diagrams",
  generate: "docs/generate-from-data.md",
  storage: "docs/features.md#storage",
  health: "docs/features.md#diagram-health-page",
  impact: "docs/features.md#impact-view",
  editing: "docs/features.md#whos-editing",
  config: "docs/features.md#config-explorer",
  cables: "docs/features.md#cable-maps",
  circuits: "docs/features.md#circuit-inventories",
  runbooks: "docs/features.md#change-runbooks",
  runbookRun: "docs/features.md#run-a-change",
  racks: "docs/features.md#rack-elevations",
  sites: "docs/features.md#site-packages",
  ipplans: "docs/features.md#ip-and-vlan-plans",
  topology: "docs/features.md#topology-view",
  reference: "docs/features.md#syntax-reference",
  present: "docs/features.md#presentation",
} as const;

export type DocsPage = keyof typeof PAGE_DOCS;

/** In-app URL for a repo-relative guide, including an optional #anchor. */
export function localDocHref(target: string): string {
  return `/docs/${target.replace(/^\/+/, "")}`;
}

export function docsHref(page: DocsPage): string {
  return localDocHref(PAGE_DOCS[page]);
}
