/**
 * Presentation surface color. The rendered SVG is the source of truth there.
 * The editor preview canvas uses `previewCanvasSurface` instead, so it does
 * not read the SVG stylesheet. That first `background` is often an edge-label
 * chip, not the page.
 */

/**
 * Mermaid 13 theme page colors. `classic` and `classic-dark` are Mermaid 12's
 * `default` and `dark`. `default` and `dark` are the Mermaid 13 look. `auto`
 * follows the viewer's color scheme, so a file gets the light page.
 */
const THEME_BACKGROUNDS: Record<string, string> = {
  default: "#ffffff",
  dark: "#13141f",
  auto: "#ffffff",
  classic: "#f4f4f4",
  "classic-dark": "#333333",
  neutral: "#ffffff",
  forest: "#ffffff",
  base: "#ffffff",
  neo: "#ffffff",
  "neo-dark": "#333333",
  redux: "#ffffff",
  "redux-dark": "#333333",
  "redux-color": "#ffffff",
  "redux-dark-color": "#333333",
};

const IGNORED_COLORS = new Set(["none", "transparent", "initial", "inherit", "unset"]);

function usableColor(value: string | undefined): string | null {
  if (!value) return null;
  const color = value.replace(/!important/gi, "").trim();
  if (!color || IGNORED_COLORS.has(color.toLowerCase()) || color.startsWith("url(")) return null;
  return color;
}

/**
 * Color painted inside the SVG. Mermaid often sets `background-color: transparent`
 * on the SVG, which must not win: a fullscreen element with a transparent
 * background is painted black by the browser.
 */
export function backgroundFromSvg(svg: string): string | null {
  for (const match of svg.matchAll(/(?:background-color|background)\s*:\s*([^;}"]+)/gi)) {
    const color = usableColor(match[1]);
    if (color) return color;
  }
  const tagged = svg.match(/<rect\b[^>]*class="[^"]*\bbackground\b[^"]*"[^>]*>/i);
  if (tagged) {
    const fill = tagged[0].match(/\bfill="([^"]+)"/i) ?? tagged[0].match(/fill:\s*([^;}"]+)/i);
    const color = usableColor(fill?.[1]);
    if (color) return color;
  }
  return null;
}

export function themeBackground(
  theme: string | null | undefined,
  variables?: Record<string, unknown> | null,
): string | null {
  const fromVar = variables?.background;
  if (typeof fromVar === "string" && fromVar.trim()) return fromVar.trim();
  if (!theme) return null;
  return THEME_BACKGROUNDS[theme] ?? null;
}

const INK_KEYS = ["primaryTextColor", "textColor", "lineColor", "nodeTextColor"] as const;

const DARK_SURFACE = "#333333";
const LIGHT_SURFACE = "#f4f4f4";

function hexLuminance(value: string): number | null {
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(value.trim());
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split("").map((part) => part + part).join("");
  if (hex.length === 8) hex = hex.slice(0, 6);
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}

function complementarySurface(theme: string | null | undefined, variables?: Record<string, unknown> | null): string {
  for (const key of INK_KEYS) {
    const raw = variables?.[key];
    if (typeof raw !== "string") continue;
    const luminance = hexLuminance(raw);
    if (luminance == null) continue;
    return luminance >= 0.55 ? DARK_SURFACE : LIGHT_SURFACE;
  }
  const name = theme?.trim().toLowerCase() ?? "";
  if (!name || name.includes("dark")) return DARK_SURFACE;
  return LIGHT_SURFACE;
}

/**
 * Editor preview canvas color. A theme variable or preset background wins.
 * Otherwise the built-in page map is used. This does not read the SVG.
 */
export function previewCanvasSurface(
  theme: string | null | undefined,
  variables?: Record<string, unknown> | null,
): string {
  const fromVar = variables?.background;
  if (typeof fromVar === "string" && usableColor(fromVar)) return fromVar.trim();
  const name = theme?.trim() ?? "";
  return themeBackground(name || null, null) ?? complementarySurface(name || null, variables);
}

/** Grid line color that stays visible on the preview surface. */
export function previewGridInk(surface: string): string {
  const luminance = hexLuminance(surface);
  if (luminance == null) return "#000000";
  return luminance < 0.55 ? "#ffffff" : "#000000";
}

/**
 * Whether a drawing's own lines are light or dark, from the line or text color
 * in the first styles Mermaid writes. A card uses it to put a page behind a
 * drawing that would not show on the card. Null when the file does not say.
 */
export function drawingInk(svg: string): "light" | "dark" | null {
  const color = /--mermaid-(?:lineColor|textColor),\s*(#[0-9a-f]{3,8})/i.exec(svg)?.[1] ?? /<style[^>]*>[^{]*\{[^}]*\bfill:\s*(#[0-9a-f]{3,8})/i.exec(svg)?.[1];
  const luminance = color ? hexLuminance(color) : null;
  if (luminance == null) return null;
  return luminance > 0.55 ? "light" : "dark";
}
