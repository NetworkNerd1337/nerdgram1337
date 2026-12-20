import { describe, expect, it } from "vitest";
import { lintDiagramSource, mermaidSyntaxDiagnostic } from "../src/mermaidSyntax.js";
import { locateParseError } from "../src/parseError.js";

describe("parse error lines", () => {
  it("uses the error's offset and short message, not the code frame", () => {
    const source = "flowchart LR\n  A -->\n";
    const located = locateParseError(
      {
        message: "Error at line 2, column 3: Expected a node id.\n2 |   A -->\n  |   ^^^",
        code: "SYNTAX",
        line: 2,
        column: 3,
        offset: 15,
        length: 5,
        shortMessage: "Expected a node id.",
      },
      source,
    );
    expect(located.line).toBe(2);
    expect(located.column).toBe(3);
    expect(source.slice(located.from, located.to)).toBe("A -->");
    expect(located.message).toBe("Line 2, column 3: Expected a node id.");
  });

  it("reads the line and column from the message when the error has no offset", () => {
    const source = "flowchart LR\n  A -->\n";
    const located = locateParseError(new Error("Error at line 2, column 8: Expected a node id."), source);
    expect(located.line).toBe(2);
    expect(located.column).toBe(8);
    expect(located.message).toBe("Line 2, column 8: Expected a node id.");
  });

  it("adds the front matter lines Mermaid strips before parsing", async () => {
    const source = "---\ntitle: T\n---\nflowchart LR\n  A -->\n";
    const diagnostic = await mermaidSyntaxDiagnostic(source);
    expect(diagnostic?.ruleId).toBe("parse");
    expect(diagnostic?.severity).toBe("error");
    expect(diagnostic?.line).toBe(5);
    expect(source.split("\n")[diagnostic!.line - 1]).toContain("-->");
  });

  it("does not report a syntax error for a diagram Mermaid can parse", async () => {
    const diagnostic = await mermaidSyntaxDiagnostic("flowchart LR\n  A[One] --> B[Two]\n");
    expect(diagnostic).toBeNull();
  });

  it("does not flag the Mermaid body when the settings block is broken", async () => {
    const source = "---\ntitle: [\n---\nflowchart LR\n  A --> B\n";
    expect(await mermaidSyntaxDiagnostic(source)).toBeNull();
    const errors = (await lintDiagramSource(source)).filter((item) => item.severity === "error");
    expect(errors.map((item) => item.ruleId)).toEqual(["front-matter"]);
    expect(source.split("\n")[3]).toContain("flowchart LR");
  });
});
