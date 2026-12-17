import { describe, expect, it } from "vitest";
import {
  MAX_ESCALATION_STEPS,
  changedConfigurationItems,
  changedTextLines,
  diagramDiffRunbook,
  diagramStem,
  diffHasChanges,
  escalationRunbookName,
  scopeLines,
  type DiffForRunbook,
} from "../src/lib/diffRunbook";
import { normalizeRunbook } from "../../server/src/runbooks/model.ts";

const describeEndpoint = (endpoint: { label: string }) => endpoint.label;

function diff(overrides: Partial<DiffForRunbook> = {}): DiffForRunbook {
  return {
    path: "Sites/Core network.mmd",
    semantic: true,
    from: { ref: "rev-1", id: "rev-1", name: "Pre-change", label: "Pre-change", createdAt: "2026-11-14T12:00:00.000Z" },
    to: { ref: "current", id: null, name: null, label: "Current", createdAt: "2026-11-21T15:00:00.000Z" },
    summary: [
      "Added node dist3.",
      "Removed node old-fw.",
      "Relabeled dist2 from `Dist 2` to `Distribution 2`.",
      "Added link from core1 to dist3.",
    ],
    text: {
      unified: "",
      rows: [
        { kind: "same", left: "flowchart LR", right: "flowchart LR", leftLine: 1, rightLine: 1 },
        { kind: "remove", left: "  core1 --> old-fw", right: null, leftLine: 2, rightLine: null },
        { kind: "change", left: "  dist2[Dist 2]", right: "  dist2[Distribution 2]", leftLine: 3, rightLine: 2 },
        { kind: "add", left: null, right: "  core1 --> dist3", leftLine: null, rightLine: 3 },
      ],
    },
    fromSource: "flowchart LR\n  core1 --> old-fw\n  dist2[Dist 2]\n",
    toSource: "flowchart LR\n  dist2[Distribution 2]\n  core1 --> dist3\n",
    nodes: {
      added: [{ id: "dist3", label: "Dist 3" }],
      removed: [{ id: "old-fw", label: "old-fw" }],
      changed: [{ id: "dist2", changes: [{ field: "label", from: "Dist 2", to: "Distribution 2" }] }],
    },
    edges: {
      added: [{ from: "core1", to: "dist3", index: 0, label: "" }],
      removed: [{ from: "core1", to: "old-fw", index: 0, label: "uplink" }],
      changed: [],
    },
    clicks: { added: [], removed: [], changed: [] },
    subgraphs: { added: [{ id: "dc2", title: "DC 2" }], removed: [], changed: [{ id: "dc1", from: "DC", to: "DC 1" }] },
    frontMatter: [{ field: "title", from: "Core", to: "Core network" }],
    ...overrides,
  };
}

describe("diagram diff to change runbook", () => {
  it("only offers escalation when the versions differ", () => {
    expect(diffHasChanges(diff())).toBe(true);
    expect(diffHasChanges(diff({ toSource: diff().fromSource }))).toBe(false);
  });

  it("names the runbook after the diagram", () => {
    expect(diagramStem("Sites/Core network.mmd")).toBe("Core network");
    expect(diagramStem("")).toBe("Diagram");
    expect(escalationRunbookName("Sites/Core network.mmd")).toBe("Core network change");
  });

  it("lists the nodes the change touches as configuration items", () => {
    expect(changedConfigurationItems(diff())).toEqual(["Dist 3 (dist3)", "old-fw", "Distribution 2 (dist2)"]);
    expect(changedConfigurationItems(diff({ nodes: undefined }))).toEqual([]);
  });

  it("groups the changed elements for In scope", () => {
    expect(scopeLines(diff())).toEqual([
      "Nodes added: Dist 3 (dist3)",
      "Nodes removed: old-fw",
      "Nodes changed: Distribution 2 (dist2)",
      "Links added: core1 → dist3",
      "Links removed: core1 → old-fw (uplink)",
      "Subgraphs added: DC 2",
      "Subgraphs renamed: DC → DC 1",
      "Front matter changed: title",
    ]);
  });

  it("keeps only the changed text lines, with line numbers", () => {
    expect(changedTextLines(diff())).toEqual([
      "- 2:   core1 --> old-fw",
      "- 3:   dist2[Dist 2]",
      "+ 2:   dist2[Distribution 2]",
      "+ 3:   core1 --> dist3",
    ]);
  });

  it("fills only the fields that describe the difference", () => {
    const runbook = diagramDiffRunbook(diff(), describeEndpoint);
    expect(runbook.name).toBe("Core network change");
    expect(runbook.fields.shortDescription).toBe("Update Core network");
    expect(runbook.fields.description).toContain("Escalated from the version history of Sites/Core network.mmd.");
    expect(runbook.fields.description).toContain("Compared Pre-change (from) with Current (to).");
    expect(runbook.fields.description).toContain('- Relabeled dist2 from "Dist 2" to "Distribution 2".');
    expect(runbook.fields.configurationItems).toBe("Dist 3 (dist3), old-fw, Distribution 2 (dist2)");
    expect(runbook.fields.inScope).toContain("Nodes added: Dist 3 (dist3)");
    expect(runbook.fields.implementationPlan).toContain("Update Sites/Core network.mmd so it matches Current.");
    expect(runbook.fields.implementationPlan).toContain("Text diff (- from, + to):\n- 2:   core1 --> old-fw");
    expect(runbook.fields.backoutPlan).toBe(
      "Open Version history for Sites/Core network.mmd and restore Pre-change. That puts the diagram back to how it was before this change.",
    );
    // Defaults stay. Nothing is invented for the person who owns the change.
    expect(runbook.fields.changeType).toBe("Normal");
    expect(runbook.fields.state).toBe("Draft");
    for (const field of ["changeOwner", "implementer", "approvers", "plannedStart", "plannedEnd", "risk", "impact", "cabDate"] as const) {
      expect(runbook.fields[field]).toBe("");
    }
  });

  it("adds an implementation step per change, a validation step, and a rollback step", () => {
    const runbook = diagramDiffRunbook(diff(), describeEndpoint);
    expect(runbook.steps.map((step) => [step.id, step.phase, step.task])).toEqual([
      ["s1", "Implementation", "Added node dist3."],
      ["s2", "Implementation", "Removed node old-fw."],
      ["s3", "Implementation", 'Relabeled dist2 from "Dist 2" to "Distribution 2".'],
      ["s4", "Implementation", "Added link from core1 to dist3."],
      ["s5", "Validation", "Check the diagram shows the change"],
      ["s6", "Rollback", "Restore the previous diagram version"],
    ]);
    expect(runbook.steps.every((step) => step.status === "Not started")).toBe(true);
    expect(runbook.steps.every((step) => step.target === "Sites/Core network.mmd")).toBe(true);
    expect(runbook.steps[4]?.details).toBe("Version history → Compare Pre-change with Current");
    expect(runbook.steps[5]?.expectedResult).toBe("The diagram matches Pre-change.");
    // The draft is a valid runbook file as it stands.
    expect(normalizeRunbook(runbook)).toEqual(runbook);
  });

  it("uses one text step when the diagram type has no node and edge diff", () => {
    const runbook = diagramDiffRunbook(
      diff({
        semantic: false,
        summary: ["This diagram type does not have a node and edge diff. The comparison is the text diff.", "The diagram text changed. See the text diff."],
        nodes: undefined,
        edges: undefined,
        subgraphs: undefined,
        frontMatter: undefined,
      }),
      describeEndpoint,
    );
    expect(runbook.fields.configurationItems).toBe("");
    expect(runbook.fields.inScope).toBe("The diagram text in Sites/Core network.mmd. See the implementation plan.");
    expect(runbook.fields.description).not.toContain("does not have a node and edge diff");
    expect(runbook.steps.map((step) => step.task)).toEqual([
      "The diagram text changed. See the text diff.",
      "Check the diagram shows the change",
      "Restore the previous diagram version",
    ]);
  });

  it("caps the implementation steps and sums up the rest", () => {
    const summary = Array.from({ length: MAX_ESCALATION_STEPS + 3 }, (_, index) => `Added node n${index}.`);
    const runbook = diagramDiffRunbook(diff({ summary }), describeEndpoint);
    expect(runbook.steps).toHaveLength(MAX_ESCALATION_STEPS + 3);
    expect(runbook.steps[MAX_ESCALATION_STEPS]?.task).toBe("Make the other 3 changes in the implementation plan");
    expect(runbook.steps.at(-1)?.phase).toBe("Rollback");
  });
});
