/**
 * Export helpers that do not need a live diagram. Mermaid 13 draws every
 * label as SVG text. Exports ask for written-out colors so files read the
 * same outside a browser. PNG and JPG paint the theme background.
 */

/** Per-render Mermaid config for an export: static colors, no CSS variables. */
export const STATIC_COLOR_OUTPUT: Record<string, unknown> = { output: { cssVariables: false } };

/**
 * Fill color for an export. A transparent PNG is the only format that stays
 * transparent, and only when that choice is explicit. Every other export uses
 * the diagram background, then the theme background.
 */
export function exportBackgroundColor(options: {
  transparent?: boolean;
  fromSvg?: string | null;
  fromTheme?: string | null;
}): string | null {
  if (options.transparent) return null;
  const fromSvg = options.fromSvg?.trim();
  if (fromSvg) return fromSvg;
  const fromTheme = options.fromTheme?.trim();
  if (fromTheme) return fromTheme;
  return "#ffffff";
}

export function svgHasForeignObject(svg: string): boolean {
  return /<foreignObject\b/i.test(svg);
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Insert a background rect as the first shape so the file is not transparent outside a browser. */
export function insertBackgroundRect(svg: string, color: string): string {
  const open = /^<svg\b[^>]*>/i.exec(svg);
  if (!open) return svg;
  const safe = escapeAttr(color);
  let tag = open[0];
  if (/style\s*=\s*"/i.test(tag)) {
    tag = tag.replace(/style\s*=\s*"/i, `style="background-color:${safe};`);
  } else {
    tag = tag.replace(/>$/, ` style="background-color:${safe}">`);
  }
  const rect = `<rect x="0" y="0" width="100%" height="100%" fill="${safe}" class="nerdgram-export-background"/>`;
  return tag + rect + svg.slice(open[0].length);
}
