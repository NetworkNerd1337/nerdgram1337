import { describe, expect, it } from "vitest";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";
import { linkedDataDiagnostics, linkedUse } from "../../server/src/linkedDataLint.ts";
import { WARNINGS_MUTED_LINE } from "../../server/src/warningMute.ts";
import { withLinkedProblems, type ReportedDiagnostic } from "../src/lib/mermaidLint";
import { LINT_RULES } from "../src/lib/lintSettings";

const SOURCE = [
  "---",
  "nerdgram:",
  "  cableMaps:",
  "    - Lab.cablemap.json",
  "---",
  "flowchart LR",
  "  A --> B",
  "  %% nerdgram:tag A>B cable:PATCH-7 cable:NOPE-1",
  "",
].join("\n");

function linked(source: string) {
  const map = emptyCableMap("Lab cables");
  map.runs = [{ ...blankRun("r1"), label: "PATCH-7" }];
  return linkedDataDiagnostics(linkedUse(source), {
    ipPlans: [],
    cableMaps: [{ path: "Lab.cablemap.json", status: "ready", document: map }],
    circuitInventories: [],
  });
}

const PARSE: ReportedDiagnostic = { ruleId: "parse", severity: "error", message: "Bad", from: 0, to: 1, line: 1, column: 1, fixes: [] };

describe("linked problems in the code pane", () => {
  it("adds linked warnings to the problems list in source order", () => {
    const items = withLinkedProblems(SOURCE, [PARSE], linked(SOURCE));
    expect(items.map((item) => item.ruleId)).toEqual(["parse", "linked-unknown-cable"]);
    expect(items[1]?.message).toBe("Cable NOPE-1 is not in a linked cable map.");
    expect(items[1]?.line).toBe(8);
  });

  it("drops linked warnings when the diagram mutes warnings, and keeps errors", () => {
    const muted = SOURCE.replace("flowchart LR", `${WARNINGS_MUTED_LINE}\nflowchart LR`);
    expect(withLinkedProblems(muted, [PARSE], linked(muted)).map((item) => item.ruleId)).toEqual(["parse"]);
  });

  it("lists the linked rules under Check rules", () => {
    const ids = LINT_RULES.map((rule) => rule.id);
    for (const id of ["linked-missing-document", "linked-unknown-cable", "linked-unknown-circuit", "linked-circuit-term", "linked-unknown-vlan", "linked-unknown-subnet"]) {
      expect(ids).toContain(id);
    }
  });
});
