import { displayName } from "./paths";

export {
  applyDiagramPatch,
  diagramConfigKey,
  diagramInitConfig,
  effectiveDiagramTheme,
  initDirectiveTheme,
  NODE_LABEL_WRAP_WIDTH,
  withNodeLabelRoom,
  diagramMetaFrom,
  diagramSearchRank,
  matchFrontMatter,
  migrateInitDirectives,
  parseDiagram,
  thumbnailCacheKey,
  DEFAULT_FONT_FAMILY,
  DEFAULT_IP_LABELS,
  MERMAID_MAX_EDGES,
  MERMAID_MAX_TEXT_SIZE,
  ELK_NODE_PLACEMENTS,
  FALLBACK_THEME,
  isDarkMermaidTheme,
  mermaidFallbackTheme,
  FLOWCHART_CURVES,
  MERMAID_LAYOUTS,
  MERMAID_LOOKS,
  MERMAID_THEMES,
} from "../../../server/src/frontMatter.ts";

export type {
  ApplyResult,
  DiagramDocument,
  DiagramMeta,
  DiagramPatch,
  DiagramSearchFields,
  IpLabelOptions,
  MigrateResult,
  Scalar,
} from "../../../server/src/frontMatter.ts";

const THEME_LABELS: Record<string, string> = {
  default: "Default",
  dark: "Dark",
  auto: "Auto (light or dark)",
  classic: "Classic",
  "classic-dark": "Classic dark",
  neutral: "Neutral",
  forest: "Forest",
  base: "Base",
  neo: "Neo",
  "neo-dark": "Neo dark",
  redux: "Redux",
  "redux-dark": "Redux dark",
  "redux-color": "Redux color",
  "redux-dark-color": "Redux dark color",
};

export function themeLabel(theme: string): string {
  return THEME_LABELS[theme] ?? theme;
}

const LOOK_LABELS: Record<string, string> = { classic: "Classic", handDrawn: "Hand-drawn", neo: "Neo (Mermaid 12)" };

export function lookLabel(look: string): string {
  return LOOK_LABELS[look] ?? look;
}

const LAYOUT_LABELS: Record<string, string> = {
  layered: "Layered",
  dagre: "Layered (dagre)",
  elk: "ELK",
  "elk.stress": "ELK stress",
  "elk.force": "ELK force",
  "elk.mrtree": "ELK tree",
  "elk.radial": "ELK radial",
  grid: "Grid",
  "tidy-tree": "Tidy tree",
};

export function layoutLabel(layout: string): string {
  return LAYOUT_LABELS[layout] ?? layout;
}

/** True when a layout name runs on ELK, so the ELK options apply. */
export function isElkLayout(layout: string | null | undefined): boolean {
  return layout === "elk" || Boolean(layout?.startsWith("elk."));
}

/** Front matter title when the file has one, otherwise the file name. */
export function diagramHeading(title: string | null | undefined, path: string): string {
  const trimmed = title?.trim();
  return trimmed ? trimmed : displayName(path);
}
