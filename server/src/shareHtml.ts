/**
 * One self-contained HTML file for a diagram.
 *
 * The SVG is inlined. Title and description are escaped. The page does not
 * fetch fonts, scripts, or images. Pan and zoom are a short script in the file.
 */

export type ShareHtmlInput = {
  title: string;
  description?: string;
  svg: string;
};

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

/** Drop `on…=` attributes, including a second `on` glued to the name. */
function stripOnAttributes(value: string): string {
  let out = "";
  let index = 0;
  while (index < value.length) {
    if (!isSpace(value[index] ?? "")) {
      out += value[index];
      index += 1;
      continue;
    }
    const spaceAt = index;
    while (index < value.length && isSpace(value[index] ?? "")) index += 1;
    const nameAt = index;
    if ((value[index] ?? "").toLowerCase() !== "o" || (value[index + 1] ?? "").toLowerCase() !== "n") {
      out += value.slice(spaceAt, nameAt);
      continue;
    }
    while (index < value.length && isNameChar(value[index] ?? "")) index += 1;
    while (index < value.length && isSpace(value[index] ?? "")) index += 1;
    if (value[index] !== "=") {
      out += value.slice(spaceAt, nameAt);
      index = nameAt;
      continue;
    }
    index += 1;
    while (index < value.length && isSpace(value[index] ?? "")) index += 1;
    const quote = value[index];
    if (quote === '"' || quote === "'") {
      index += 1;
      while (index < value.length && value[index] !== quote) index += 1;
      if (index < value.length) index += 1;
    } else {
      while (index < value.length && !isSpace(value[index] ?? "") && value[index] !== ">") index += 1;
    }
  }
  return out;
}

function stripElement(value: string, tag: string): string {
  let current = value;
  const open = `<${tag}`;
  const close = `</${tag}`;
  let guard = 0;
  while (guard < 20) {
    guard += 1;
    const lower = current.toLowerCase();
    const start = lower.indexOf(open);
    if (start < 0) break;
    const end = lower.indexOf(`${close}>`, start);
    current = end < 0 ? current.slice(0, start) : current.slice(0, start) + current.slice(end + close.length + 1);
  }
  return current;
}

/** Keep fragment links. Every other URL becomes `#` so the file does not fetch. */
function neutralizeUrls(value: string): string {
  return value.replace(
    /(\s(?:href|xlink:href|src)\s*=\s*)(["'])([^"']*)\2/gi,
    (_match, prefix: string, quote: string, url: string) => {
      const decoded = decodeUrl(url);
      if (decoded.startsWith("#") && !decoded.startsWith("#//")) return `${prefix}${quote}${url}${quote}`;
      return `${prefix}${quote}#${quote}`;
    },
  );
}

/** SVG for the share file. Script, foreign HTML, event handlers, and remote URLs are removed. */
export function sanitizeShareSvg(svg: string): string {
  const start = svg.toLowerCase().indexOf("<svg");
  if (start < 0) return "";
  const end = svg.toLowerCase().lastIndexOf("</svg>");
  const slice = end > start ? svg.slice(start, end + "</svg>".length) : svg.slice(start);
  let current = slice;
  for (const tag of ["script", "foreignobject", "iframe", "object", "embed"]) {
    current = stripElement(current, tag);
  }
  return neutralizeUrls(stripOnAttributes(current));
}

const PAGE_STYLE = `
  html, body { margin: 0; height: 100%; background: #f4f6f8; color: #1b1e27; font-family: sans-serif; }
  header { padding: 12px 16px 8px; }
  h1 { font-size: 1.15rem; margin: 0; font-weight: 650; }
  header p { margin: 6px 0 0; line-height: 1.4; }
  #viewport { height: calc(100% - 72px); overflow: hidden; cursor: grab; touch-action: none; }
  #stage { transform-origin: 0 0; }
  #stage svg { display: block; }
`.trim();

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

export function buildShareHtml(input: ShareHtmlInput): string {
  const title = input.title.trim() || "Diagram";
  const description = (input.description ?? "").trim();
  const svg = sanitizeShareSvg(input.svg);
  const descriptionBlock = description ? `\n  <p>${escapeHtml(description)}</p>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${PAGE_STYLE}
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(title)}</h1>${descriptionBlock}
  <p>Read-only. Drag to pan. Scroll to zoom.</p>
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
