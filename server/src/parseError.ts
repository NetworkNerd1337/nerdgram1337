import { parseDiagram } from "./frontMatter.js";

/**
 * Turn a Mermaid parse failure into a line, a column, and a short sentence.
 * Mermaid 13 throws a `MermaidError` with `offset` and `length` into the
 * text it was given, front matter included, and a one-line `shortMessage`.
 * Its `message` adds a code frame, which the editor does not need.
 */

export type ParseLocation = {
  line: number;
  column: number;
  from: number;
  to: number;
  message: string;
};

type MermaidErrorFields = {
  code?: string;
  line?: number;
  column?: number;
  offset?: number;
  length?: number;
  shortMessage?: string;
};

/** True when Mermaid rejected the text as a diagram it cannot read, with a place to point at. */
export function isMermaidSyntaxError(error: unknown): boolean {
  const fields = readFields(error);
  if (fields?.code) return fields.code === "SYNTAX";
  const message = error instanceof Error ? error.message : String(error);
  return /^Error at line \d+, column \d+:/i.test(message);
}

/** True when no diagram type was found, such as plain text. */
export function isUnsupportedDiagramError(error: unknown): boolean {
  const fields = readFields(error);
  if (fields?.code === "UNSUPPORTED_DIAGRAM") return true;
  const message = error instanceof Error ? error.message : String(error);
  return /no diagram type detected/i.test(message);
}

export function locateParseError(error: unknown, source: string): ParseLocation {
  const fields = readFields(error);
  const message = error instanceof Error ? error.message : String(error);
  let from: number;
  let length = 0;
  if (fields && typeof fields.offset === "number" && fields.offset >= 0) {
    from = Math.min(fields.offset, source.length);
    length = typeof fields.length === "number" && fields.length > 0 ? fields.length : 0;
  } else {
    const at = /line (\d+), column (\d+)/i.exec(message);
    const line = at ? Math.max(1, Number(at[1])) : typeof fields?.line === "number" ? fields.line : 1;
    const column = at ? Math.max(1, Number(at[2])) : typeof fields?.column === "number" ? fields.column : 1;
    from = offsetOf(source, line, column);
  }
  const span = spanFor(source, from, length);
  return { ...span, message: plainMessage(span.line, span.column, fields?.shortMessage ?? firstLine(message)) };
}

/**
 * A broken settings block is the only error to report. Mermaid's parser
 * also rejects that file, often on a later line that is valid diagram text.
 * That second hit is not a separate problem.
 */
export function settingsBlockHidesSyntaxError(source: string): boolean {
  return parseDiagram(source).malformed;
}

function readFields(error: unknown): MermaidErrorFields | null {
  if (!error || typeof error !== "object") return null;
  const record = error as Record<string, unknown>;
  const fields: MermaidErrorFields = {};
  if (typeof record.code === "string") fields.code = record.code;
  for (const key of ["line", "column", "offset", "length"] as const) {
    if (typeof record[key] === "number" && Number.isFinite(record[key])) fields[key] = record[key] as number;
  }
  if (typeof record.shortMessage === "string" && record.shortMessage.trim()) fields.shortMessage = record.shortMessage;
  return fields;
}

function offsetOf(source: string, line: number, column: number): number {
  const lines = source.split(/\n/);
  const index = Math.min(Math.max(line - 1, 0), Math.max(lines.length - 1, 0));
  let start = 0;
  for (let i = 0; i < index; i += 1) start += (lines[i]?.length ?? 0) + 1;
  const text = (lines[index] ?? "").replace(/\r$/, "");
  return start + Math.min(Math.max(column - 1, 0), text.length);
}

/**
 * The line and column of a place in the text, and the range to highlight on
 * that line. Mermaid often points just past the end of a line ("got the end
 * of the text"). Then the token before it is highlighted, and the column
 * stays where Mermaid put it.
 */
function spanFor(source: string, offset: number, length: number): Omit<ParseLocation, "message"> {
  const before = source.slice(0, offset);
  const line = before.split("\n").length;
  const lineStart = before.lastIndexOf("\n") + 1;
  const newline = source.indexOf("\n", lineStart);
  const lineEnd = (newline < 0 ? source.length : newline) - (newline > 0 && source[newline - 1] === "\r" ? 1 : 0);
  const column = Math.min(offset, lineEnd) - lineStart + 1;
  let from = Math.min(offset, lineEnd);
  let to = length > 0 ? Math.min(from + length, lineEnd) : from;
  if (!source.slice(from, to).trim()) {
    let end = from;
    while (end > lineStart && /\s/.test(source[end - 1] ?? "")) end -= 1;
    let start = end;
    while (start > lineStart && !/\s/.test(source[start - 1] ?? "")) start -= 1;
    if (end > start) {
      from = start;
      to = end;
    }
  }
  if (to <= from) to = Math.min(from + 1, Math.max(source.length, from + 1));
  return { line, column, from, to };
}

function firstLine(message: string): string {
  const text = message.split("\n")[0] ?? "";
  return text.replace(/^Error at line \d+, column \d+:\s*/i, "");
}

function plainMessage(line: number, column: number, detail: string): string {
  const where = `Line ${line}, column ${column}`;
  const sentence = detail.replace(/\s+/g, " ").trim();
  if (!sentence) return `${where}: this isn't valid Mermaid.`;
  return `${where}: ${sentence}`;
}
