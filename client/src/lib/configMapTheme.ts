/** Theme colours and the offline HTML export for the Config explorer map. */

/**
 * d3-zoom reads `svg.width.baseVal`. An outermost svg defaults that length to
 * 100%, and reading it throws before the percentage can resolve. Pixel
 * attributes give the zoom a number. CSS still sizes the element.
 */
export function giveMarkmapViewport(svg: SVGSVGElement): void {
  const box = svg.getBoundingClientRect();
  const width = box.width > 0 ? Math.round(box.width) : 640;
  const height = box.height > 0 ? Math.round(box.height) : 448;
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
}

/**
 * Fit only when the svg has a real box. A zero-size host makes Markmap write
 * translate(NaN,NaN) scale(NaN). Replacing NaN with 0 leaves scale(0).
 */
export function fitMarkmapWhenReady(map: { fit: (maxScale?: number) => Promise<void> }, svg: SVGSVGElement): Promise<void> {
  if (!markmapHostIsReady(svg)) return Promise.resolve();
  return map.fit();
}

export function markmapHostIsReady(svg: SVGSVGElement): boolean {
  const box = svg.getBoundingClientRect();
  return box.width > 1 && box.height > 1;
}

/**
 * Size Markmap should fit into. `clientWidth` ignores a CSS rotate on the
 * presentation frame. The bounding box is that rotated frame, and fitting
 * into it parks the tree in a corner.
 */
export function markmapLayoutSize(svg: SVGSVGElement): { width: number; height: number } | null {
  const width = svg.clientWidth;
  const height = svg.clientHeight;
  if (width > 1 && height > 1) return { width, height };
  const box = svg.getBoundingClientRect();
  if (box.width > 1 && box.height > 1) return { width: box.width, height: box.height };
  return null;
}

/** Fit using the layout size, even while a parent CSS transform is applied. */
export function fitMarkmapInLayout(map: { fit: (maxScale?: number) => Promise<void> }, svg: SVGSVGElement): Promise<void> {
  const size = markmapLayoutSize(svg);
  if (!size) return Promise.resolve();
  const previous = svg.getBoundingClientRect;
  svg.getBoundingClientRect = () => new DOMRect(0, 0, size.width, size.height);
  try {
    return map.fit();
  } finally {
    svg.getBoundingClientRect = previous;
  }
}

export function markmapPalette(root?: Element): string[] {
  if (typeof document === "undefined") return ["#2f6f8f", "#1e5c86", "#2a6a4a", "#8a5a12", "#1c2420"];
  const style = getComputedStyle(root ?? document.documentElement);
  const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return [pick("--accent", "#2f6f8f"), pick("--topo-router", "#1e5c86"), pick("--topo-switch", "#2a6a4a"), pick("--topo-firewall", "#8a5a12"), pick("--ink", "#1c2420")];
}

export function resolvedThemeColor(name: string, fallback: string, root?: Element): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(root ?? document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** Replace theme variables so a saved map still has lines, text, and open circles. */
export function inlineThemeColors(markup: string, root?: Element): string {
  const ink = resolvedThemeColor("--ink", "#1c2420", root);
  const line = resolvedThemeColor("--line", "#8aa090", root);
  const bg = resolvedThemeColor("--bg", "#f3f6f4", root);
  const font = resolvedThemeColor("--font-sans", "sans-serif", root);
  const circle = resolvedThemeColor("--bg-elevated", "#ffffff", root);
  return markup
    .replaceAll("var(--markmap-circle-open-bg)", circle)
    .replaceAll("var(--ink)", ink)
    .replaceAll("var(--line)", line)
    .replaceAll("var(--bg)", bg)
    .replaceAll("var(--font-sans)", font);
}

/** Standalone export. A system stack keeps the file small and off the network. */
export const EXPORT_FONT_STACK = '"Segoe UI", system-ui, sans-serif';

export function offlineConfigHtml(svg: string, title: string): string {
  const ink = resolvedThemeColor("--ink", "#1c2420");
  const bg = resolvedThemeColor("--bg", "#f3f6f4");
  const font = EXPORT_FONT_STACK;
  const body = inlineThemeColors(svg).replace(/font-family:\s*[^;}{]+/g, `font-family: ${font}`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; background: ${bg}; color: ${ink}; font-family: ${font}; }
  svg { width: 100%; height: 100vh; background: ${bg}; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
