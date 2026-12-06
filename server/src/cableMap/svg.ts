/** Drop active content from an SVG so an export cannot run a handler or taint a canvas. */

export function sanitizeSvg(svg: string): string {
  let next = svg.replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, "");
  next = next.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  next = next.replace(/\s(?:on[a-z]+|href|xlink:href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (match) => {
    if (/^\s(?:href|xlink:href)\s*=/i.test(match) && !/javascript:|data:/i.test(match)) return match;
    return "";
  });
  return next;
}

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;";
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === '"') return "&quot;";
    return "&#39;";
  });
}
