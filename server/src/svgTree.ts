import { render } from "dom-serializer";
import { parseDocument } from "htmlparser2";
import { httpFail } from "./storage.js";

/** Mermaid nests a few dozen levels at most. Parsing slows with the square of the depth. */
export const MAX_SVG_DEPTH = 1000;

export type SvgDocument = ReturnType<typeof parseDocument>;
type SvgNode = SvgDocument["children"][number];
export type SvgElement = Extract<SvgNode, { attribs: unknown }>;
/** What to do with an element: keep it and visit its children, or remove both. */
export type SvgVisit = "keep" | "remove";

/** Every SVG and HTML element fits. A browser reads `<<b>` as text and then a `<b>` element. */
const ELEMENT_NAME = /^[A-Za-z][A-Za-z0-9_.:-]*$/;

const COMMENT_END = /--!?>/g;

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
      if (svg.startsWith("--", index + 1)) {
        COMMENT_END.lastIndex = index + 3;
        index = COMMENT_END.test(svg) ? COMMENT_END.lastIndex : length;
      } else if (svg.startsWith("[CDATA[", index + 1)) index = after("]]>", index + 8);
      // `>` right after `<!` or `<!-` does not end the declaration.
      else index = after(">", index + (svg[index + 1] === "-" ? 3 : 2));
    } else if (first === "?") {
      index = after("?>", index + 1);
    } else if (first === "/") {
      index += 1;
      while (index < length && isSpace(svg.charCodeAt(index))) index += 1;
      const start = index;
      while (index < length && svg[index] !== ">" && svg[index] !== "/" && !isSpace(svg.charCodeAt(index))) index += 1;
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
export function parseSvg(svg: string): SvgDocument {
  if (svgNestsDeeperThan(svg, MAX_SVG_DEPTH)) {
    throw httpFail(400, "The SVG is nested too deeply.", "invalid");
  }
  return parseDocument(svg, { xmlMode: true });
}

/** Write a parsed SVG back out as XML. */
export function renderSvg(document: SvgDocument): string {
  return render(document, { xmlMode: true });
}

// Each pattern matches one thing at one place, so none of them can backtrack over a long run.
const TEXT = /[^<]+/y;
const SPACE = /[ \t\n\f\r]+/y;
const TAG_START = /<\/?[A-Za-z][A-Za-z0-9_.:-]*/y;
const TAG_END = /\/?>/y;
const ATTRIBUTE_NAME = /[^ \t\n\f\r"'<>/=]+/y;
const EQUALS = /=/y;
const ATTRIBUTE_VALUE = /"[^"<]*"|'[^'<]*'/y;

/**
 * True when the SVG is only text and complete tags with quoted attributes, so
 * a browser that reads it as HTML sees the same tags as the XML parser. The
 * page shows some drawings as HTML. `<!--><b>-->` is one comment in XML and a
 * `<b>` element in HTML, for example. Write any other SVG out with `renderSvg`.
 */
export function isPlainMarkup(svg: string): boolean {
  let index = 0;
  const skip = (pattern: RegExp): boolean => {
    pattern.lastIndex = index;
    if (!pattern.test(svg)) return false;
    index = pattern.lastIndex;
    return true;
  };
  while (index < svg.length) {
    if (skip(TEXT)) continue;
    if (!skip(TAG_START)) return false;
    let spaced = skip(SPACE);
    while (!skip(TAG_END)) {
      if (!spaced || !skip(ATTRIBUTE_NAME)) return false;
      skip(SPACE);
      if (!skip(EQUALS)) return false;
      skip(SPACE);
      if (!skip(ATTRIBUTE_VALUE)) return false;
      spaced = skip(SPACE);
    }
  }
  return true;
}

/**
 * Visit every element once and remove the ones `visit` asks for. Only elements
 * and text stay: comments and declarations go, and a CDATA section becomes
 * text, because HTML ends all three in other places than XML does. An element
 * whose name is not a plain one goes too.
 *
 * This takes one pass over the tree. Removing elements one at a time from a
 * long list of siblings takes time that grows with the square of its length.
 */
export function walkSvg(document: SvgDocument, visit: (element: SvgElement) => SvgVisit): void {
  const pending: { children: SvgNode[] }[] = [document];
  while (pending.length) {
    const parent = pending.pop()!;
    const kept: SvgNode[] = [];
    for (const child of parent.children) {
      if ("attribs" in child) {
        if (!ELEMENT_NAME.test(child.name) || visit(child) === "remove") continue;
        pending.push(child);
        kept.push(child);
      } else if (child.type === "text") {
        kept.push(child);
      } else if (child.type === "cdata") {
        for (const text of child.children) kept.push(text);
      }
    }
    parent.children = kept;
  }
}
