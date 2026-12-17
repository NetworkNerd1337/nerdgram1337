import type { HistoryDiff } from "../types";
import {
  blankStep,
  emptyRunbook,
  stepRowId,
  withRecordField,
  type RunbookDocument,
  type RunbookStep,
} from "../../../server/src/runbooks/model.ts";

/** The parts of a diagram comparison that a change runbook is built from. */
export type DiffForRunbook = Pick<
  HistoryDiff,
  "path" | "semantic" | "from" | "to" | "summary" | "text" | "fromSource" | "toSource"
> &
  Partial<Pick<HistoryDiff, "nodes" | "edges" | "clicks" | "subgraphs" | "frontMatter">>;

type Endpoint = HistoryDiff["from"];

/** Implementation steps made from one comparison. The rest are summed up in one last step. */
export const MAX_ESCALATION_STEPS = 100;

/** Summary lines that say there is nothing to list. They are not changes to plan. */
const NOT_A_CHANGE = [
  /^This diagram type does not have a node and edge diff\b/,
  /^No changes\.$/,
  /^No node or edge changes to report\b/,
];

/** True when the two versions differ. Only then can the comparison become a change runbook. */
export function diffHasChanges(diff: Pick<HistoryDiff, "fromSource" | "toSource">): boolean {
  return diff.fromSource !== diff.toSource;
}

/** The diagram's file name without its folder or `.mmd`. */
export function diagramStem(path: string): string {
  const name = path.split("/").pop() ?? "";
  return name.replace(/\.mmd$/i, "").trim() || "Diagram";
}

/** The name a new runbook starts with: `<diagram> change`. */
export function escalationRunbookName(path: string): string {
  return `${diagramStem(path)} change`;
}

/** Summary text reads as plain sentences in a runbook. Code marks become quotes. */
function plain(line: string): string {
  return line.replace(/`([^`]*)`/g, "\"$1\"");
}

function changeLines(diff: DiffForRunbook): string[] {
  return diff.summary.filter((line) => !NOT_A_CHANGE.some((pattern) => pattern.test(line))).map(plain);
}

function nodeName(node: { id: string; label?: string }): string {
  const label = node.label?.trim();
  return label && label !== node.id ? `${label} (${node.id})` : node.id;
}

function changedNodeName(node: { id: string; changes?: { field: string; to: string }[] }): string {
  const relabel = node.changes?.find((change) => change.field === "label");
  return nodeName({ id: node.id, label: relabel?.to });
}

function linkName(edge: { from: string; to: string; label?: string }): string {
  const label = edge.label?.trim();
  return label ? `${edge.from} → ${edge.to} (${label})` : `${edge.from} → ${edge.to}`;
}

function unique(items: string[]): string[] {
  return [...new Set(items.filter((item) => item.trim()))];
}

/** Node names touched by the change, for Configuration items. */
export function changedConfigurationItems(diff: DiffForRunbook): string[] {
  const nodes = diff.nodes;
  if (!nodes) return [];
  return unique([...nodes.added.map(nodeName), ...nodes.removed.map(nodeName), ...nodes.changed.map(changedNodeName)]);
}

/** The changed elements, one group per line, for In scope. */
export function scopeLines(diff: DiffForRunbook): string[] {
  const lines: string[] = [];
  const add = (label: string, items: string[]) => {
    const list = unique(items);
    if (list.length > 0) lines.push(`${label}: ${list.join(", ")}`);
  };
  add("Nodes added", diff.nodes?.added.map(nodeName) ?? []);
  add("Nodes removed", diff.nodes?.removed.map(nodeName) ?? []);
  add("Nodes changed", diff.nodes?.changed.map(changedNodeName) ?? []);
  add("Links added", diff.edges?.added.map(linkName) ?? []);
  add("Links removed", diff.edges?.removed.map(linkName) ?? []);
  add("Links changed", diff.edges?.changed.map(linkName) ?? []);
  add("Subgraphs added", diff.subgraphs?.added.map((group) => group.title || group.id) ?? []);
  add("Subgraphs removed", diff.subgraphs?.removed.map((group) => group.title || group.id) ?? []);
  add("Subgraphs renamed", diff.subgraphs?.changed.map((group) => `${group.from} → ${group.to}`) ?? []);
  add(
    "Click links changed",
    [...(diff.clicks?.added ?? []), ...(diff.clicks?.removed ?? []), ...(diff.clicks?.changed ?? [])].map((click) => click.nodeId),
  );
  add("Front matter changed", diff.frontMatter?.map((change) => change.field) ?? []);
  return lines;
}

/** Only the lines that differ, as `-` and `+` lines with their line numbers. */
export function changedTextLines(diff: Pick<HistoryDiff, "text">): string[] {
  const lines: string[] = [];
  for (const row of diff.text.rows) {
    if (row.kind === "same") continue;
    if ((row.kind === "remove" || row.kind === "change") && row.left !== null) lines.push(`- ${row.leftLine ?? ""}: ${row.left}`);
    if ((row.kind === "add" || row.kind === "change") && row.right !== null) lines.push(`+ ${row.rightLine ?? ""}: ${row.right}`);
  }
  return lines;
}

function bullets(lines: string[]): string {
  return lines.map((line) => `- ${line}`).join("\n");
}

function implementationSteps(changes: string[], path: string): RunbookStep[] {
  const steps: RunbookStep[] = [];
  const shown = changes.slice(0, MAX_ESCALATION_STEPS);
  for (const change of shown) {
    steps.push({ ...blankStep(stepRowId(steps.length), "Implementation"), status: "Not started", task: change, target: path });
  }
  const rest = changes.length - shown.length;
  if (rest > 0) {
    steps.push({
      ...blankStep(stepRowId(steps.length), "Implementation"),
      status: "Not started",
      task: `Make the other ${rest} change${rest === 1 ? "" : "s"} in the implementation plan`,
      target: path,
    });
  }
  if (steps.length === 0) {
    steps.push({
      ...blankStep(stepRowId(0), "Implementation"),
      status: "Not started",
      task: "Make the diagram text changes in the implementation plan",
      target: path,
    });
  }
  return steps;
}

/**
 * A new change runbook for the difference between two versions of a Mermaid
 * diagram. Only the parts that describe the difference are filled in. Owners,
 * dates, approvals, and risk stay blank for the person who owns the change.
 */
export function diagramDiffRunbook(
  diff: DiffForRunbook,
  describe: (endpoint: Endpoint) => string,
  name = escalationRunbookName(diff.path),
): RunbookDocument {
  const stem = diagramStem(diff.path);
  const from = describe(diff.from);
  const to = describe(diff.to);
  const changes = changeLines(diff);
  const scope = scopeLines(diff);
  const textLines = changedTextLines(diff);
  const items = changedConfigurationItems(diff);

  const description = [
    `Escalated from the version history of ${diff.path}.`,
    `Compared ${from} (from) with ${to} (to).`,
    ...(changes.length > 0 ? ["", "Change summary:", bullets(changes)] : []),
  ].join("\n");
  const plan = [
    `Update ${diff.path} so it matches ${to}.`,
    ...(changes.length > 0 ? ["", "Changes:", bullets(changes)] : []),
    ...(textLines.length > 0 ? ["", "Text diff (- from, + to):", ...textLines] : []),
  ].join("\n");

  let doc = emptyRunbook(name);
  doc = withRecordField(doc, "shortDescription", `Update ${stem}`);
  doc = withRecordField(doc, "description", description);
  doc = withRecordField(doc, "configurationItems", items.join(", "));
  doc = withRecordField(doc, "inScope", scope.length > 0 ? scope.join("\n") : `The diagram text in ${diff.path}. See the implementation plan.`);
  doc = withRecordField(doc, "implementationPlan", plan);
  doc = withRecordField(
    doc,
    "backoutPlan",
    `Open Version history for ${diff.path} and restore ${from}. That puts the diagram back to how it was before this change.`,
  );
  const steps = implementationSteps(changes, diff.path);
  steps.push({
    ...blankStep(stepRowId(steps.length), "Validation"),
    status: "Not started",
    task: "Check the diagram shows the change",
    details: `Version history → Compare ${from} with Current`,
    target: diff.path,
    expectedResult: "The change summary matches the implementation plan.",
  });
  steps.push({
    ...blankStep(stepRowId(steps.length), "Rollback"),
    status: "Not started",
    task: "Restore the previous diagram version",
    details: `Version history → restore ${from}`,
    target: diff.path,
    expectedResult: `The diagram matches ${from}.`,
  });
  return { ...doc, steps };
}
