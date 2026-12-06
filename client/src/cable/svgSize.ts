const PNG_MAX_EDGE = 4096;
const PNG_MIN_WIDTH = 720;

/** Pixel size for a PNG. Percentage widths are ignored; the viewBox is the size. */
export function svgRasterSize(svg: string, maxEdge = PNG_MAX_EDGE): { width: number; height: number } {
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

function viewBoxSize(svg: string): { x: number; y: number; width: number; height: number } | null {
  const raw = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svg)?.[1];
  if (!raw) return null;
  const parts = raw.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  return { x: parts[0] ?? 0, y: parts[1] ?? 0, width: Math.abs(parts[2] ?? 0), height: Math.abs(parts[3] ?? 0) };
}

/** Split a picture that would become too narrow once the long edge is capped. */
export function svgPages(svg: string): string[] {
  const box = viewBoxSize(svg);
  if (!box || box.width < 2 || box.height < 2) return [svg];
  const pageHeight = Math.max(160, Math.floor(box.width * (PNG_MAX_EDGE / PNG_MIN_WIDTH)));
  const scaledWidth = box.width * Math.min(1, PNG_MAX_EDGE / Math.max(box.width, box.height));
  if (box.height <= pageHeight || scaledWidth >= PNG_MIN_WIDTH) return [svg];
  const pages: string[] = [];
  for (let y = box.y; y < box.y + box.height - 1; y += pageHeight) {
    const height = Math.min(pageHeight, box.y + box.height - y);
    const viewBox = `${box.x} ${y} ${box.width} ${height}`;
    const next = /viewBox\s*=\s*["'][^"']+["']/i.test(svg)
      ? svg.replace(/viewBox\s*=\s*["'][^"']+["']/i, `viewBox="${viewBox}"`)
      : svg.replace(/<svg\b/i, `<svg viewBox="${viewBox}"`);
    pages.push(next);
  }
  return pages.length > 0 ? pages : [svg];
}

function lengthAttr(svg: string, name: string): number {
  const raw = new RegExp(`\\s${name}\\s*=\\s*["']([\\d.]+)`, "i").exec(svg)?.[1];
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}
