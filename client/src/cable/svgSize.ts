/** Pixel size for a PNG. Percentage widths are ignored; the viewBox is the size. */
export function svgRasterSize(svg: string, maxEdge = 4096): { width: number; height: number } {
  const box = viewBoxSize(svg);
  let width = box?.width ?? 0;
  let height = box?.height ?? 0;
  if (width < 2 || height < 2) {
    width = lengthAttr(svg, "width");
    height = lengthAttr(svg, "height");
  }
  if (width < 2 || height < 2) {
    width = 1200;
    height = 800;
  }
  const long = Math.max(width, height);
  const scaleUp = long < 1400 ? 1400 / long : 1;
  let outW = width * scaleUp;
  let outH = height * scaleUp;
  const cap = Math.max(outW, outH);
  if (cap > maxEdge) {
    const down = maxEdge / cap;
    outW *= down;
    outH *= down;
  }
  return { width: Math.max(2, Math.round(outW)), height: Math.max(2, Math.round(outH)) };
}

/** Give the SVG pixel width and height so a canvas raster uses the viewBox, not 300×150. */
export function svgWithPixelSize(svg: string): { svg: string; width: number; height: number } {
  const size = svgRasterSize(svg);
  const next = svg.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    const stripped = attrs
      .replace(/\swidth\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\sheight\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return `<svg${stripped} width="${size.width}" height="${size.height}">`;
  });
  return { svg: next, width: size.width, height: size.height };
}

function viewBoxSize(svg: string): { width: number; height: number } | null {
  const raw = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svg)?.[1];
  if (!raw) return null;
  const parts = raw.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  return { width: Math.abs(parts[2] ?? 0), height: Math.abs(parts[3] ?? 0) };
}

function lengthAttr(svg: string, name: string): number {
  const raw = new RegExp(`\\s${name}\\s*=\\s*["']([\\d.]+)`, "i").exec(svg)?.[1];
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}
