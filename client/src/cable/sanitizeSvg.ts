const DROP = new Set(["script", "foreignobject", "iframe", "object", "embed", "link", "meta", "base"]);

/** Browser copy of the export sanitizer. It parses the SVG instead of matching tags with a regexp. */
export function sanitizeSvg(svg: string): string {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() === "parsererror") return "";
  const elements = [root, ...root.querySelectorAll("*")];
  for (const element of elements) {
    if (!element.parentNode && element !== root) continue;
    if (DROP.has(element.localName.toLowerCase())) {
      element.remove();
      continue;
    }
    for (const attr of [...element.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name.includes(":on")) {
        element.removeAttribute(attr.name);
        continue;
      }
      if ((name === "href" || name === "src" || name.endsWith(":href")) && isActiveUrl(attr.value)) {
        element.removeAttribute(attr.name);
      }
    }
  }
  return new XMLSerializer().serializeToString(root);
}

function isActiveUrl(value: string): boolean {
  let decoded = "";
  for (const char of value.trim()) {
    if (char.charCodeAt(0) > 32) decoded += char;
  }
  decoded = decoded.toLowerCase();
  if (decoded.startsWith("javascript:") || decoded.startsWith("vbscript:")) return true;
  if (!decoded.startsWith("data:")) return false;
  return !/^data:image\/(png|jpe?g|gif|webp)/.test(decoded);
}
