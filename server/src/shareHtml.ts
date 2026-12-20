/**
 * One self-contained HTML file for a diagram.
 *
 * The SVG is inlined. Title and description are escaped. The page does not
 * fetch fonts, scripts, or images. Pan and zoom are a short script in the file.
 */

/** One extra picture or table after the title. Used by a cable map share file. */
export type ShareSection = {
  heading: string;
  svg?: string;
  /** First row is the header. The same columns as the schedule export. */
  table?: string[][];
};

export type ShareHtmlInput = {
  title: string;
  description?: string;
  svg: string;
  /** Page color. Omitted, the page stays the light default. */
  background?: string;
  /** Header text color. Omitted, it is chosen from the background. */
  foreground?: string;
  /**
   * Extra views and a table. Omitted, the file is the diagram share page:
   * one picture, pan, and zoom.
   */
  sections?: ShareSection[];
};

const LIGHT_BACKGROUND = "#f4f6f8";
const LIGHT_FOREGROUND = "#1b1e27";
const DARK_FOREGROUND = "#f4f6f8";

/** Floor for scroll-wheel zoom. Fit may go smaller so a tall diagram still sits in the window. */
export const SHARE_MIN_SCALE = 0.2;
export const SHARE_MAX_SCALE = 8;

/** Same page colors the browser uses for an SVG or PNG export. */
const THEME_PAGE: Record<string, string> = {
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

/**
 * Page color for a shared HTML file. A `themeVariables.background` hex wins.
 * Otherwise the theme name is used. This does not read the SVG stylesheet:
 * its first `background` is an edge-label chip, not the page.
 */
export function sharePageBackground(
  theme: string | null | undefined,
  variables?: Record<string, unknown> | null,
): string {
  const fromVar = variables?.background;
  if (typeof fromVar === "string") {
    const hex = hexColor(fromVar, "");
    if (hex) return hex;
  }
  const name = theme?.trim() ?? "";
  if (THEME_PAGE[name]) return THEME_PAGE[name];
  if (name.toLowerCase().includes("dark")) return THEME_PAGE["classic-dark"];
  return "#ffffff";
}

function hexColor(value: string | undefined, fallback: string): string {
  const color = value?.trim() ?? "";
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color) ? color : fallback;
}

/** Light text on a dark page, dark text on a light page. */
export function shareForeground(background: string): string {
  const color = hexColor(background, LIGHT_BACKGROUND).slice(1);
  const full = color.length === 3 ? color.split("").map((part) => part + part).join("") : color.slice(0, 6);
  const red = Number.parseInt(full.slice(0, 2), 16);
  const green = Number.parseInt(full.slice(2, 4), 16);
  const blue = Number.parseInt(full.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance < 0.55 ? DARK_FOREGROUND : LIGHT_FOREGROUND;
}

/** Scale that fits the diagram in the viewport, then the offset that centres it. */
export function fitShareView(input: {
  viewWidth: number;
  viewHeight: number;
  contentWidth: number;
  contentHeight: number;
}): { scale: number; x: number; y: number } {
  const viewWidth = Math.max(1, input.viewWidth);
  const viewHeight = Math.max(1, input.viewHeight);
  const contentWidth = Math.max(1, input.contentWidth);
  const contentHeight = Math.max(1, input.contentHeight);
  const raw = Math.min(viewWidth / contentWidth, viewHeight / contentHeight);
  const scale = Math.min(SHARE_MAX_SCALE, raw);
  return {
    scale,
    x: (viewWidth - contentWidth * scale) / 2,
    y: (viewHeight - contentHeight * scale) / 2,
  };
}

function pageStyle(background: string, foreground: string): string {
  return `
  html, body { margin: 0; height: 100%; background: ${background}; color: ${foreground}; font-family: sans-serif; }
  body { display: flex; flex-direction: column; overflow: hidden; }
  header { padding: 12px 16px 8px; flex: none; }
  h1 { font-size: 1.15rem; margin: 0; font-weight: 650; }
  header p { margin: 6px 0 0; line-height: 1.4; }
  #viewport { flex: 1; min-height: 0; overflow: hidden; cursor: grab; touch-action: none; }
  #stage { transform-origin: 0 0; }
  #stage svg { display: block; max-width: none !important; width: auto; height: auto; }
`.trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeUrl(value: string): string {
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

function isNameChar(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isSpace(char: string): boolean {
  return char === " " || char === "\n" || char === "\r" || char === "\t";
}

function isOnAttributeAt(value: string, index: number): boolean {
  if ((value[index] ?? "").toLowerCase() !== "o" || (value[index + 1] ?? "").toLowerCase() !== "n") return false;
  if (index > 0 && isNameChar(value[index - 1] ?? "")) return false;
  return isNameChar(value[index + 2] ?? "");
}

/**
 * Drop `on…=` attributes. The name may follow whitespace or a slash, as in
 * `<svg/onload=alert(1)>`.
 */
function stripOnAttributes(value: string): string {
  let out = "";
  let index = 0;
  while (index < value.length) {
    if (!isOnAttributeAt(value, index)) {
      out += value[index];
      index += 1;
      continue;
    }
    let cursor = index + 2;
    while (cursor < value.length && isNameChar(value[cursor] ?? "")) cursor += 1;
    while (cursor < value.length && isSpace(value[cursor] ?? "")) cursor += 1;
    if (value[cursor] !== "=") {
      out += value[index];
      index += 1;
      continue;
    }
    cursor += 1;
    while (cursor < value.length && isSpace(value[cursor] ?? "")) cursor += 1;
    const quote = value[cursor];
    if (quote === '"' || quote === "'") {
      cursor += 1;
      while (cursor < value.length && value[cursor] !== quote) cursor += 1;
      if (cursor < value.length) cursor += 1;
    } else {
      while (
        cursor < value.length &&
        !isSpace(value[cursor] ?? "") &&
        value[cursor] !== ">" &&
        value[cursor] !== "/"
      ) {
        cursor += 1;
      }
    }
    index = cursor;
  }
  return out;
}

function stripElement(value: string, tag: string): string {
  let current = value;
  let from = 0;
  let guard = 0;
  const open = `<${tag}`;
  const close = `</${tag}>`;
  while (guard < 40) {
    guard += 1;
    const lower = current.toLowerCase();
    const start = lower.indexOf(open, from);
    if (start < 0) break;
    const next = lower[start + open.length] ?? "";
    if (/[a-z0-9]/.test(next)) {
      from = start + open.length;
      continue;
    }
    const endTag = lower.indexOf(close, start);
    const self = lower.indexOf("/>", start);
    const gt = lower.indexOf(">", start);
    if (self !== -1 && (endTag === -1 || self < endTag) && gt !== -1 && self <= gt + 1) {
      current = current.slice(0, start) + current.slice(self + 2);
      from = start;
      continue;
    }
    if (endTag !== -1) {
      current = current.slice(0, start) + current.slice(endTag + close.length);
      from = start;
      continue;
    }
    current = gt === -1 ? current.slice(0, start) : current.slice(0, start) + current.slice(gt + 1);
    from = start;
  }
  return current;
}

function fragmentUrl(raw: string): boolean {
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, "").trim();
  const decoded = decodeUrl(trimmed).trim();
  const squashed = decoded.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (
    squashed.startsWith("javascript:") ||
    squashed.startsWith("vbscript:") ||
    squashed.startsWith("data:") ||
    squashed.startsWith("http:") ||
    squashed.startsWith("https:") ||
    squashed.startsWith("//")
  ) {
    return false;
  }
  return decoded.startsWith("#") && !decoded.startsWith("#//");
}

/** Drop `@import` and any `url()` that is not a local `#fragment`. */
function sanitizeCss(css: string): string {
  const withoutImport = css.replace(/@import\b[^;]*;?/gi, "");
  return withoutImport.replace(/url\(\s*([^)]*?)\s*\)/gi, (match, inner: string) => (fragmentUrl(inner) ? match : "none"));
}

function sanitizeStyleBlocks(value: string): string {
  return value.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (block) => {
    const openEnd = block.indexOf(">");
    const closeAt = block.toLowerCase().lastIndexOf("</style>");
    if (openEnd < 0 || closeAt < openEnd) return block;
    return block.slice(0, openEnd + 1) + sanitizeCss(block.slice(openEnd + 1, closeAt)) + block.slice(closeAt);
  });
}

function sanitizeStyleAttributes(value: string): string {
  return value.replace(
    /((?:^|[\s/])style\s*=\s*)(?:(["'])([\s\S]*?)\2|([^\s>]+))/gi,
    (_match, prefix: string, quote: string | undefined, quoted: string | undefined, bare: string | undefined) => {
      const css = sanitizeCss(quote ? (quoted ?? "") : (bare ?? ""));
      return quote ? `${prefix}${quote}${css}${quote}` : `${prefix}${css}`;
    },
  );
}

/** Keep fragment links. Every other href, including an unquoted `javascript:`, becomes `#`. */
function neutralizeUrls(value: string): string {
  return value.replace(
    /((?:xlink:)?href|src)\s*=\s*(?:(["'])([^"']*)\2|([^\s>"']+))/gi,
    (match, name: string, quote: string | undefined, quoted: string | undefined, bare: string | undefined) => {
      const url = quote ? (quoted ?? "") : (bare ?? "");
      if (fragmentUrl(url)) return match;
      return quote ? `${name}=${quote}#${quote}` : `${name}=#`;
    },
  );
}

/** Mermaid splits one label across several tspans. Join them so the words stay one string. */
function joinSplitLabelText(svg: string): string {
  return svg.replace(/(?:<tspan\b[^>]*text-inner-tspan[^>]*>[^<]*<\/tspan>\s*){2,}/gi, (group) => {
    const parts = [...group.matchAll(/<tspan\b[^>]*>([^<]*)<\/tspan>/gi)].map((match) => match[1] ?? "");
    const text = parts
      .join("")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    return `<tspan class="text-inner-tspan">${text}</tspan>`;
  });
}
export function sanitizeShareSvg(svg: string): string {
  const start = svg.toLowerCase().indexOf("<svg");
  if (start < 0) return "";
  const end = svg.toLowerCase().lastIndexOf("</svg>");
  const slice = end > start ? svg.slice(start, end + "</svg>".length) : svg.slice(start);
  let current = joinSplitLabelText(slice);
  for (const tag of ["script", "foreignobject", "iframe", "object", "embed", "animate", "animatetransform", "set"]) {
    current = stripElement(current, tag);
  }
  current = sanitizeStyleAttributes(sanitizeStyleBlocks(current));
  return neutralizeUrls(stripOnAttributes(current));
}

const PAGE_SCRIPT = `
(function () {
  var stage = document.getElementById("stage");
  var viewport = document.getElementById("viewport");
  if (!stage || !viewport) return;
  var scale = 1;
  var x = 0;
  var y = 0;
  var drag = null;
  function apply() {
    stage.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ")";
  }
  function contentSize(svg) {
    var box = svg && svg.viewBox && svg.viewBox.baseVal;
    if (box && box.width > 0 && box.height > 0) return { w: box.width, h: box.height };
    if (!svg) return { w: Math.max(1, stage.offsetWidth), h: Math.max(1, stage.offsetHeight) };
    var bounds = svg.getBoundingClientRect();
    var laid = scale > 0 ? scale : 1;
    return { w: Math.max(1, bounds.width / laid), h: Math.max(1, bounds.height / laid) };
  }
  function fit() {
    var svg = stage.querySelector("svg");
    var size = contentSize(svg);
    if (svg) {
      svg.setAttribute("width", String(size.w));
      svg.setAttribute("height", String(size.h));
      svg.style.width = size.w + "px";
      svg.style.height = size.h + "px";
    }
    var viewWidth = Math.max(1, viewport.clientWidth);
    var viewHeight = Math.max(1, viewport.clientHeight);
    var raw = Math.min(viewWidth / size.w, viewHeight / size.h);
    scale = Math.min(8, raw > 0 ? raw : 1);
    x = (viewWidth - size.w * scale) / 2;
    y = (viewHeight - size.h * scale) / 2;
    apply();
  }
  fit();
  window.addEventListener("resize", fit);
  viewport.addEventListener("dblclick", function (event) {
    event.preventDefault();
    fit();
  });
  window.addEventListener("keydown", function (event) {
    if (event.key === "0" && !event.metaKey && !event.ctrlKey && !event.altKey) fit();
  });
  viewport.addEventListener("wheel", function (event) {
    event.preventDefault();
    var next = scale * (event.deltaY < 0 ? 1.1 : 0.9);
    scale = Math.min(8, Math.max(0.2, next));
    apply();
  }, { passive: false });
  viewport.addEventListener("pointerdown", function (event) {
    drag = { px: event.clientX, py: event.clientY, x: x, y: y };
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointermove", function (event) {
    if (!drag) return;
    x = drag.x + (event.clientX - drag.px);
    y = drag.y + (event.clientY - drag.py);
    apply();
  });
  viewport.addEventListener("pointerup", function () { drag = null; });
  viewport.addEventListener("pointercancel", function () { drag = null; });
})();
`.trim();

function tableHtml(rows: string[][]): string {
  const [header, ...body] = rows;
  if (!header || header.length === 0) return "";
  const head = header.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("");
  const lines = body
    .map((row) => `<tr>${header.map((_, index) => `<td>${escapeHtml(row[index] ?? "")}</td>`).join("")}</tr>`)
    .join("\n");
  return `<table>\n<thead><tr>${head}</tr></thead>\n<tbody>\n${lines}\n</tbody>\n</table>`;
}

function sectionHtml(sections: ShareSection[]): string {
  return sections
    .map((section) => {
      const picture = sanitizeShareSvg(section.svg ?? "");
      const figure = picture ? `\n<div class="share-figure">\n${picture}\n</div>` : "";
      const table = section.table ? `\n${tableHtml(section.table)}` : "";
      if (!figure && !table) return "";
      return `<section>\n<h2>${escapeHtml(section.heading.trim() || "Section")}</h2>${figure}${table}\n</section>`;
    })
    .filter(Boolean)
    .join("\n");
}

function documentStyle(background: string, foreground: string): string {
  return `
  html, body { margin: 0; background: ${background}; color: ${foreground}; font-family: sans-serif; }
  body { padding: 0 0 24px; }
  header { padding: 12px 16px 8px; }
  h1 { font-size: 1.15rem; margin: 0; font-weight: 650; }
  h2 { font-size: 1rem; margin: 20px 0 8px; font-weight: 650; }
  header p { margin: 6px 0 0; line-height: 1.4; }
  section { padding: 0 16px; }
  .share-figure { overflow: auto; }
  .share-figure svg { display: block; max-width: 100%; height: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 0.85rem; }
  th, td { border: 1px solid currentColor; padding: 4px 6px; text-align: left; vertical-align: top; }
`.trim();
}

function buildSectionShareHtml(input: ShareHtmlInput, background: string, foreground: string): string {
  const title = input.title.trim() || "Cable map";
  const description = (input.description ?? "").trim();
  const descriptionBlock = description ? `\n  <p>${escapeHtml(description)}</p>` : "";
  const lead = sanitizeShareSvg(input.svg);
  const leadFigure = lead ? `\n<div class="share-figure">\n${lead}\n</div>\n` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${documentStyle(background, foreground)}
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(title)}</h1>${descriptionBlock}
  <p>Read-only. This file does not call NerdGram.</p>
</header>
${leadFigure}${sectionHtml(input.sections ?? [])}
</body>
</html>
`;
}

export function buildShareHtml(input: ShareHtmlInput): string {
  const title = input.title.trim() || "Diagram";
  const description = (input.description ?? "").trim();
  const svg = sanitizeShareSvg(input.svg);
  const background = hexColor(input.background, LIGHT_BACKGROUND);
  const foreground = hexColor(input.foreground, shareForeground(background));
  if (input.sections && input.sections.length > 0) return buildSectionShareHtml(input, background, foreground);
  const descriptionBlock = description ? `\n  <p>${escapeHtml(description)}</p>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${pageStyle(background, foreground)}
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(title)}</h1>${descriptionBlock}
  <p>Read-only. Drag to pan. Scroll to zoom. Double-click or press 0 to fit.</p>
</header>
<div id="viewport"><div id="stage">
${svg}
</div></div>
<script>
${PAGE_SCRIPT}
</script>
</body>
</html>
`;
}
