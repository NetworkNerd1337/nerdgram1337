// The slim build reads XML the same way and leaves out parse5. The published CLI bundles it.
import type { CheerioAPI } from "cheerio/slim";
import { load } from "cheerio/slim";
import { httpFail } from "./storage.js";

/** Mermaid nests a few dozen levels at most. Parsing slows with the square of the depth. */
export const MAX_SVG_DEPTH = 1000;

type SvgNode = ReturnType<CheerioAPI["root"]>[0]["children"][number];
export type SvgElement = Extract<SvgNode, { attribs: unknown }>;
/** What to do with an element: keep it and visit its children, or remove both. */
export type SvgVisit = "keep" | "remove";

function isSpace(code: number): boolean {
  return code === 32 || code === 10 || code === 9 || code === 12 || code === 13;
}

/**
 * True when tags nest deeper than `limit`. Reads tags by the same rules as the
 * XML parser, so markup that is not well formed cannot hide its depth. Stops at
 * the limit, and takes one pass over the text.
 */
export function svgNestsDeeperThan(svg: string, limit: number): boolean {
  const open: string[] = [];
  const length = svg.length;
  const after = (text: string, from: number): number => {
    const at = svg.indexOf(text, from);
    return at === -1 ? length : at + text.length;
  };
  let index = svg.indexOf("<");
  while (index !== -1 && index < length) {
    index += 1;
    const first = svg[index];
    if (first === "!") {
      // `<!-->` is a whole comment, and `>` right after `<!` or `<!-` does not end the declaration.
      if (svg.startsWith("--", index + 1)) index = after("-->", index + 1);
      else if (svg.startsWith("[CDATA[", index + 1)) index = after("]]>", index + 8);
      else index = after(">", index + (svg[index + 1] === "-" ? 3 : 2));
    } else if (first === "?") {
      index = after(">", index);
    } else if (first === "/") {
      index += 1;
      while (index < length && isSpace(svg.charCodeAt(index))) index += 1;
      const start = index;
      while (index < length && svg[index] !== ">" && !isSpace(svg.charCodeAt(index))) index += 1;
      const at = open.lastIndexOf(svg.slice(start, index));
      if (at !== -1) open.length = at;
      index = after(">", index);
    } else if (first !== undefined && first !== ">" && !isSpace(first.charCodeAt(0))) {
      const start = index;
      while (index < length && svg[index] !== ">" && svg[index] !== "/" && !isSpace(svg.charCodeAt(index))) index += 1;
      open.push(svg.slice(start, index));
      if (open.length > limit) return true;
      const end = tagEnd(svg, index);
      if (end.selfClosed) open.pop();
      index = end.index;
    }
    index = svg.indexOf("<", index);
  }
  return false;
}

/** Skip the attributes of a tag. `index` is just after its name. */
function tagEnd(svg: string, from: number): { index: number; selfClosed: boolean } {
  const length = svg.length;
  let index = from;
  while (index < length) {
    const char = svg[index];
    if (char === ">") return { index: index + 1, selfClosed: false };
    if (char === "/") {
      index += 1;
      while (index < length && isSpace(svg.charCodeAt(index))) index += 1;
      if (svg[index] === ">") return { index: index + 1, selfClosed: true };
      continue;
    }
    if (isSpace(svg.charCodeAt(index))) {
      index += 1;
      continue;
    }
    // An attribute name. Its first character can be anything, `=` and quotes included.
    index += 1;
    while (index < length && svg[index] !== "=" && svg[index] !== ">" && svg[index] !== "/" && !isSpace(svg.charCodeAt(index))) {
      index += 1;
    }
    while (index < length && isSpace(svg.charCodeAt(index))) index += 1;
    if (svg[index] !== "=") continue;
    index += 1;
    while (index < length && isSpace(svg.charCodeAt(index))) index += 1;
    const quote = svg[index];
    if (quote === '"' || quote === "'") {
      const close = svg.indexOf(quote, index + 1);
      index = close === -1 ? length : close + 1;
    } else {
      while (index < length && svg[index] !== ">" && !isSpace(svg.charCodeAt(index))) index += 1;
    }
  }
  return { index: length, selfClosed: false };
}

/** Parse an SVG as XML. Refuses one that nests too deeply before the parser sees it. */
export function parseSvg(svg: string): CheerioAPI {
  if (svgNestsDeeperThan(svg, MAX_SVG_DEPTH)) {
    throw httpFail(400, "The SVG is nested too deeply.", "invalid");
  }
  return load(svg, { xml: true });
}

/**
 * Visit every element once and remove the ones `visit` asks for. This walks the
 * tree directly: a `$("*")` search and a `.remove()` per element take time that
 * grows with the square of the document (GHSA-42h4-gpjh-8xhf).
 */
export function walkSvg($: CheerioAPI, visit: (element: SvgElement) => SvgVisit): void {
  const pending: { children: SvgNode[] }[] = [$.root()[0]!];
  while (pending.length) {
    const parent = pending.pop()!;
    let removed = false;
    const kept = parent.children.filter((child) => {
      if ("attribs" in child && visit(child) === "remove") {
        removed = true;
        return false;
      }
      if ("children" in child) pending.push(child);
      return true;
    });
    if (removed) parent.children = kept;
  }
}
