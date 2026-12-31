import { exportFileStem } from "./exportName";
import { plainFontWeights } from "./pdfFontWeight";
import { renderForExport, renderForShare } from "./mermaidRender";
import { buildShareHtml, shareForeground, sharePageBackground } from "../../../server/src/shareHtml.ts";
import { yieldToInput } from "./renderWait";
import { rasterExportScale, rasterScaleNote } from "./rasterScale";
import { FALLBACK_THEME, mermaidFallbackTheme } from "./frontMatter";
import { backgroundFromSvg, themeBackground } from "./svgBackground";
import { exportBackgroundColor, svgHasForeignObject } from "./exportSvg";
import { stripDangerousSvgElement } from "./svgClickUrls";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function cloneSvg(svg: SVGSVGElement): SVGSVGElement {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  stripDangerousSvgElement(clone);
  if (!clone.getAttribute("xmlns")) {
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  if (!clone.getAttribute("xmlns:xlink")) {
    clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  }
  return clone;
}

function svgToString(svg: SVGSVGElement): string {
  return new XMLSerializer().serializeToString(cloneSvg(svg));
}

function measureSvg(svg: SVGSVGElement): { width: number; height: number } {
  const bbox = svg.getBoundingClientRect();
  const width = Math.max(
    1,
    Math.ceil(
      Number(svg.viewBox.baseVal?.width) || bbox.width || svg.clientWidth || 800,
    ),
  );
  const height = Math.max(
    1,
    Math.ceil(
      Number(svg.viewBox.baseVal?.height) ||
        bbox.height ||
        svg.clientHeight ||
        600,
    ),
  );
  return { width, height };
}

/**
 * Top-left of the drawing area. Mermaid often draws above or left of zero,
 * such as a title at `viewBox="0 -50 …"`, so the background starts there.
 */
function viewBoxOrigin(svg: SVGSVGElement): { x: number; y: number } {
  const parts = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite) || parts[2]! <= 0 || parts[3]! <= 0) {
    return { x: 0, y: 0 };
  }
  return { x: parts[0]!, y: parts[1]! };
}

function paintBackground(svg: SVGSVGElement, color: string | null): SVGSVGElement {
  const clone = cloneSvg(svg);
  if (!color) return clone;
  const { width, height } = measureSvg(clone);
  const origin = viewBoxOrigin(clone);
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  rect.setAttribute("x", String(origin.x));
  rect.setAttribute("y", String(origin.y));
  rect.setAttribute("width", String(width));
  rect.setAttribute("height", String(height));
  rect.setAttribute("fill", color);
  rect.setAttribute("class", "nerdgram-export-background");
  clone.insertBefore(rect, clone.firstChild);
  clone.style.backgroundColor = color;
  return clone;
}

async function svgToCanvas(
  svg: SVGSVGElement,
  background: string | null,
): Promise<{ canvas: HTMLCanvasElement; note: string | null; scale: number }> {
  const { width, height } = measureSvg(svg);
  const scale = rasterExportScale(width, height);

  const clone = cloneSvg(svg);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));

  const svgText = new XMLSerializer().serializeToString(clone);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to rasterize SVG"));
    img.src = url;
  });

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");
  ctx.scale(scale, scale);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(image, 0, 0, width, height);
  return { canvas, note: rasterScaleNote(scale), scale };
}

/** Margin around the diagram in PDF points (1pt ≈ 1 CSS px at 72dpi). */
const PDF_MARGIN_PT = 24;
const PDF_MAX_DRAWING_PT = 14_400 - PDF_MARGIN_PT * 2;

async function svgToPdfBlob(svg: SVGSVGElement): Promise<Blob> {
  const { width, height } = measureSvg(svg);
  const clone = cloneSvg(svg);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));

  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden;";
  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    // A PDF page is at most 14400 points. A larger diagram is scaled to fit, and stays sharp when zoomed.
    const scale = Math.min(1, PDF_MAX_DRAWING_PT / Math.max(width, height));
    const pageWidth = width * scale + PDF_MARGIN_PT * 2;
    const pageHeight = height * scale + PDF_MARGIN_PT * 2;
    const orientation = pageWidth >= pageHeight ? "landscape" : "portrait";
    const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
    const pdf = new jsPDF({
      orientation,
      unit: "pt",
      format: [pageWidth, pageHeight],
      compress: true,
    });

    plainFontWeights(clone);
    await svg2pdf(clone, pdf, {
      x: PDF_MARGIN_PT,
      y: PDF_MARGIN_PT,
      width: width * scale,
      height: height * scale,
    });

    return pdf.output("blob");
  } finally {
    host.remove();
  }
}

async function canvasToPdfBlob(canvas: HTMLCanvasElement, scale: number): Promise<Blob> {
  const fit = Math.min(1, (PDF_MAX_DRAWING_PT * scale) / Math.max(canvas.width, canvas.height));
  const width = Math.max(1, (canvas.width / scale) * fit);
  const height = Math.max(1, (canvas.height / scale) * fit);
  const pageWidth = width + PDF_MARGIN_PT * 2;
  const pageHeight = height + PDF_MARGIN_PT * 2;
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    orientation: pageWidth >= pageHeight ? "landscape" : "portrait",
    unit: "pt",
    format: [pageWidth, pageHeight],
    compress: true,
  });
  const image = canvas.toDataURL("image/png");
  pdf.addImage(image, "PNG", PDF_MARGIN_PT, PDF_MARGIN_PT, width, height);
  return pdf.output("blob");
}

export function elementFromSvg(text: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  return root instanceof SVGSVGElement ? root : null;
}

export type ExportFormat = "svg" | "png" | "jpg" | "pdf" | "html";

export type ExportOptions = {
  /** Diagram source. Used to re-render SVG, PDF, and HTML with SVG text labels. */
  source?: string;
  /** Shown under the title in an HTML share file. */
  description?: string;
  fallbackTheme?: string;
  theme?: string | null;
  themeVariables?: Record<string, unknown> | null;
  /** PNG only. Every other format paints the theme background. */
  transparent?: boolean;
  /** When this returns true, the file is not downloaded. */
  isCancelled?: () => boolean;
  /** Use current lens: dims what the view hides in every drawing the export makes. */
  dim?: (svg: ParentNode) => void;
  /** Use current lens: names the view, as the SVG description and under the title in HTML. */
  caption?: string;
};

/** The lens caption as an SVG `<desc>`, the first child, so a reader of the file sees it. */
function withCaption(svg: SVGSVGElement, caption: string | undefined): SVGSVGElement {
  if (!caption) return svg;
  const desc = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "desc");
  desc.setAttribute("data-nerdgram-lens", "");
  desc.textContent = caption;
  svg.insertBefore(desc, svg.firstChild);
  return svg;
}

export type DiagramExportResult = {
  /** Set when PNG, JPG, or a canvas PDF was drawn below 2×. */
  note: string | null;
};

export async function exportDiagram(
  svg: SVGSVGElement,
  baseName: string,
  format: ExportFormat,
  options: ExportOptions = {},
): Promise<DiagramExportResult> {
  const stem = exportFileStem(baseName, "diagram");
  const safe = format === "png" && options.transparent ? `${stem}-transparent` : stem;
  const live = svg.cloneNode(true) as SVGSVGElement;
  live.querySelectorAll(".nerdgram-link-badge").forEach((node) => node.remove());
  options.dim?.(live);
  withCaption(live, options.caption);
  const liveText = svgToString(live);
  const fill = exportBackgroundColor({
    transparent: format === "png" && options.transparent === true,
    fromSvg: backgroundFromSvg(liveText),
    fromTheme: themeBackground(options.theme ?? mermaidFallbackTheme(options.fallbackTheme ?? FALLBACK_THEME), options.themeVariables),
  });

  let vector: SVGSVGElement | null = null;
  if ((format === "svg" || format === "pdf") && options.source?.trim()) {
    try {
      const rendered = await renderForExport(options.source, options.fallbackTheme);
      if (!svgHasForeignObject(rendered)) vector = elementFromSvg(rendered);
      if (vector) {
        options.dim?.(vector);
        withCaption(vector, options.caption);
      }
    } catch {
      vector = null;
    }
  }

  await yieldToInput();
  if (options.isCancelled?.()) return { note: null };

  if (format === "html") {
    let svgText = liveText;
    if (options.source?.trim()) {
      try {
        svgText = await renderForShare(options.source, options.fallbackTheme);
        if (options.dim) {
          const shared = elementFromSvg(svgText);
          if (shared) {
            options.dim(shared);
            svgText = svgToString(shared);
          }
        }
      } catch {
        svgText = liveText;
      }
    }
    await yieldToInput();
    if (options.isCancelled?.()) return { note: null };
    const pageBackground = sharePageBackground(
      options.theme ?? mermaidFallbackTheme(options.fallbackTheme ?? FALLBACK_THEME),
      options.themeVariables,
    );
    const html = buildShareHtml({
      title: baseName || "diagram",
      description: [options.description, options.caption].filter((line) => line?.trim()).join(" ") || undefined,
      svg: svgText,
      background: pageBackground,
      foreground: shareForeground(pageBackground),
    });
    triggerDownload(new Blob([html], { type: "text/html;charset=utf-8" }), `${safe}.html`);
    return { note: null };
  }

  if (format === "svg") {
    const painted = paintBackground(vector ?? live, fill);
    triggerDownload(
      new Blob([svgToString(painted)], { type: "image/svg+xml;charset=utf-8" }),
      `${safe}.svg`,
    );
    return { note: null };
  }

  if (format === "pdf") {
    const painted = paintBackground(vector ?? live, fill);
    if (vector) {
      try {
        const blob = await svgToPdfBlob(painted);
        await yieldToInput();
        if (options.isCancelled?.()) return { note: null };
        triggerDownload(blob, `${safe}.pdf`);
        return { note: null };
      } catch {
        // The vector PDF could not be built. Fall through to the scaled canvas.
      }
    }
    const drawn = await svgToCanvas(paintBackground(live, fill), fill);
    await yieldToInput();
    if (options.isCancelled?.()) return { note: null };
    triggerDownload(await canvasToPdfBlob(drawn.canvas, drawn.scale), `${safe}.pdf`);
    return { note: drawn.note };
  }

  const drawn = await svgToCanvas(paintBackground(live, fill), fill);
  const mime = format === "jpg" ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob>((resolve, reject) => {
    drawn.canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Export failed"))),
      mime,
      0.92,
    );
  });
  await yieldToInput();
  if (options.isCancelled?.()) return { note: null };
  triggerDownload(blob, `${safe}.${format === "jpg" ? "jpg" : "png"}`);
  return { note: drawn.note };
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Export failed"))), "image/png");
  });
}

/** True when the text has a character the PDF's Latin font cannot draw. */
export function needsUnicodeFont(text: string): boolean {
  return [...text].some((char) => (char.codePointAt(0) ?? 0) > 255);
}

/**
 * The PDF, PNG, and HTML that Export would save for a diagram, as files in
 * memory. It draws the diagram once and needs no preview on the page. It
 * throws when Mermaid cannot draw the diagram.
 */
export async function diagramCopies(
  source: string,
  options: { title: string; description?: string; theme?: string | null; themeVariables?: Record<string, unknown> | null },
): Promise<{ pdf: Blob; png: Blob; html: string }> {
  const text = await renderForExport(source, FALLBACK_THEME);
  const svg = elementFromSvg(text);
  if (!svg) throw new Error("Could not draw that diagram.");
  const theme = options.theme ?? mermaidFallbackTheme(FALLBACK_THEME);
  const fill = exportBackgroundColor({
    transparent: false,
    fromSvg: backgroundFromSvg(text),
    fromTheme: themeBackground(theme, options.themeVariables),
  });
  const painted = paintBackground(svg, fill);
  const drawn = await svgToCanvas(painted, fill);
  const png = await canvasBlob(drawn.canvas);
  let pdf: Blob | null = null;
  // The PDF font has Latin characters only, so other text is kept as a picture.
  if (!svgHasForeignObject(text) && !needsUnicodeFont(svg.textContent ?? "")) {
    try {
      pdf = await svgToPdfBlob(painted);
    } catch {
      // The vector PDF could not be built. The canvas below holds the same picture.
    }
  }
  pdf ??= await canvasToPdfBlob(drawn.canvas, drawn.scale);
  const background = sharePageBackground(theme, options.themeVariables);
  const html = buildShareHtml({
    title: options.title,
    description: options.description,
    svg: text,
    background,
    foreground: shareForeground(background),
  });
  return { pdf, png, html };
}
