/**
 * One map from a screen to the documentation it should open.
 * The dashboard is the only page that opens the index.
 */
export const DOCS_REPO = "https://github.com/NetworkNerd1337/nerdgram1337/blob/main/";

export const PAGE_DOCS = {
  dashboard: "docs/README.md",
  settings: "docs/configuration.md#settings",
  templates: "docs/features.md#template-gallery",
  templatePresent: "docs/features.md#template-gallery",
  editor: "docs/features.md#editor-at-a-glance",
  newDiagram: "docs/features.md#new-diagrams",
  generate: "docs/generate-from-data.md",
  health: "docs/features.md#diagram-health-page",
  editing: "docs/features.md#whos-editing",
  config: "docs/features.md#config-explorer",
  cables: "docs/features.md#cable-maps",
  topology: "docs/features.md#topology-view",
  reference: "docs/features.md#syntax-reference",
  present: "docs/features.md#presentation",
} as const;

export type DocsPage = keyof typeof PAGE_DOCS;

export function docsHref(page: DocsPage): string {
  return `${DOCS_REPO}${PAGE_DOCS[page]}`;
}
