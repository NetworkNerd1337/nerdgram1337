import mermaid from "mermaid";
import { lintDiagram, type LintDiagnostic, type LintOptions } from "./diagramLint.js";
import { isMermaidEnvironmentError, locateParseError, settingsBlockHidesSyntaxError } from "./parseError.js";
import { omitMutedWarnings } from "./warningMute.js";

/**
 * Syntax errors from Mermaid's parser, as error diagnostics.
 * A clean diagram still throws in Node once parsing is finished, because
 * Mermaid then touches DOMPurify. That is not a syntax error.
 */
const EMPTY_DIAGNOSTIC: LintDiagnostic = {
  ruleId: "empty",
  severity: "warning",
  message: "This file is empty. Start with a Mermaid type such as flowchart.",
  from: 0,
  to: 0,
  line: 1,
  column: 1,
  fixes: [],
};

const NO_TYPE_MESSAGE = "No diagram type detected. Start with a Mermaid type such as flowchart.";

export async function mermaidSyntaxDiagnostic(source: string): Promise<LintDiagnostic | null> {
  if (!source.trim()) return EMPTY_DIAGNOSTIC;
  if (settingsBlockHidesSyntaxError(source)) return null;
  try {
    await mermaid.parse(source);
    return null;
  } catch (error) {
    if (isMermaidEnvironmentError(error)) return null;
    const message = error instanceof Error ? error.message : String(error);
    if (/no diagram type detected/i.test(message)) {
      return {
        ruleId: "no-diagram-type",
        severity: "error",
        message: NO_TYPE_MESSAGE,
        from: 0,
        to: source.length,
        line: 1,
        column: 1,
        fixes: [],
      };
    }
    const hash =
      error && typeof error === "object" && "hash" in error
        ? (error as { hash?: { loc?: { first_line?: number } } }).hash
        : undefined;
    const hasLocation = typeof hash?.loc?.first_line === "number" && hash.loc.first_line > 0;
    if (!hasLocation && !/parse error on line/i.test(message)) return null;
    const located = locateParseError(error, source);
    return {
      ruleId: "parse",
      severity: "error",
      message: located.message,
      from: located.from,
      to: located.to,
      line: located.line,
      column: located.column,
      fixes: [],
    };
  }
}

/**
 * Text checks plus a Mermaid syntax error, when the diagram does not parse.
 * A file that mutes warnings drops those warnings. Errors stay.
 */
/** Create and put refuse an empty file and text with no Mermaid diagram type. */
export async function unsavableDiagramMessage(source: string): Promise<string | null> {
  if (!source.trim()) return EMPTY_DIAGNOSTIC.message;
  const diagnostic = await mermaidSyntaxDiagnostic(source);
  if (diagnostic?.ruleId === "no-diagram-type") return diagnostic.message;
  return null;
}

export async function lintDiagramSource(source: string, options: LintOptions = {}): Promise<LintDiagnostic[]> {
  const diagnostics = lintDiagram(source, options);
  const syntax = await mermaidSyntaxDiagnostic(source);
  const combined = !syntax
    ? diagnostics
    : [...diagnostics, syntax].sort(
        (a, b) => a.from - b.from || a.line - b.line || String(a.ruleId).localeCompare(String(b.ruleId)),
      );
  return omitMutedWarnings(source, combined);
}
