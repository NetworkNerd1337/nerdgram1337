/**
 * Label text written into a copy of a flowchart just before it renders.
 *
 * IP plan, cable map, and circuit inventory labels each work out which lines
 * every node and link shows. This module merges those lines and writes them
 * into the Mermaid source: under a node's own label, or on a link after any
 * text it already has. Node ids and links never change, so layered views,
 * find, and click links still match the drawing.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { applyEdits, flowchartStatements, type FlowArrow, type FlowNode, type LintEdit } from "./diagramLint.js";

/** Longest label line, in characters, before values wrap to the next line. */
export const LABEL_LINE = 30;

/** Label lines for each node id and each link ref (`from>to#n`). Elements with nothing to show are left out. */
export type LabelPlan = {
  nodes: Map<string, string[]>;
  links: Map<string, string[]>;
};

/** One link the source can carry a label on. `ref` matches a link tag, `from>to#n`. */
export type LinkSite = { ref: string; from: string; to: string; arrow: FlowArrow | null };

export function emptyLabelPlan(): LabelPlan {
  return { nodes: new Map(), links: new Map() };
}

/** Lines from each plan in order. A node or link named by several plans shows all their lines. */
export function mergeLabelPlans(plans: readonly LabelPlan[]): LabelPlan {
  const merged = emptyLabelPlan();
  for (const plan of plans) {
    for (const [id, lines] of plan.nodes) merged.nodes.set(id, [...(merged.nodes.get(id) ?? []), ...lines]);
    for (const [ref, lines] of plan.links) merged.links.set(ref, [...(merged.links.get(ref) ?? []), ...lines]);
  }
  return merged;
}

/** Write a label plan into a copy of `source`. A source that is not a flowchart comes back unchanged. */
export function applyLabelPlan(source: string, plan: LabelPlan): string {
  const statements = flowchartStatements(source);
  if (!statements) return source;
  if (plan.nodes.size === 0 && plan.links.size === 0) return source;
  const edits: LintEdit[] = [];

  const nodes = statements.flatMap((statement) => statement.groups.flat());
  const shaped = new Set(nodes.filter((node) => node.shape && !(node.shape.meta && node.shape.labelFrom == null)).map((node) => node.id));
  const bare = new Set<string>();
  for (const node of nodes) {
    const lines = plan.nodes.get(node.id);
    if (!lines) continue;
    if (shaped.has(node.id)) {
      const edit = nodeLabelEdit(source, node, lines);
      if (edit) edits.push(edit);
    } else if (!bare.has(node.id) && !node.shape) {
      bare.add(node.id);
      edits.push({ from: node.to, to: node.to, insert: `["${escapeLabel(node.id)}<br/>${lines.map(escapeLabel).join("<br/>")}"]` });
    }
  }

  for (const site of linkSites(statements)) {
    const lines = plan.links.get(site.ref);
    if (!lines || !site.arrow) continue;
    const edit = arrowLabelEdit(site.arrow, lines);
    if (edit) edits.push(edit);
  }
  return edits.length > 0 ? applyEdits(source, edits) : source;
}

/**
 * Pack value texts into lines of about {@link LABEL_LINE} characters, joined
 * with ` · `, at most `maxLines` lines. The last line ends in `+N more` when
 * texts are left over.
 */
export function packLines(items: readonly string[], maxLines: number): string[] {
  const lines: string[] = [];
  let used = 0;
  for (const item of items) {
    const last = lines.length - 1;
    const current = lines[last];
    if (current != null && current.length + 3 + item.length <= LABEL_LINE) {
      lines[last] = `${current} · ${item}`;
    } else {
      if (lines.length === maxLines) break;
      lines.push(item);
    }
    used += 1;
  }
  const hidden = items.length - used;
  if (hidden > 0 && lines.length > 0) lines[lines.length - 1] = `${lines[lines.length - 1]} +${hidden} more`;
  return lines;
}

/**
 * Every link in diagram order, numbered per directed pair the same way link
 * tags are. A link drawn by a statement that joins nodes with `&` has no
 * arrow to label, because one label there would land on every link it draws.
 */
export function linkSites(statements: ReturnType<typeof flowchartStatements>): LinkSite[] {
  const sites: LinkSite[] = [];
  const seen = new Map<string, number>();
  for (const statement of statements ?? []) {
    for (let index = 0; index < statement.groups.length - 1; index += 1) {
      const left = statement.groups[index] ?? [];
      const right = statement.groups[index + 1] ?? [];
      const arrow = statement.arrows[index] ?? null;
      const single = left.length === 1 && right.length === 1;
      for (const from of left) {
        for (const to of right) {
          const pair = `${from.id}>${to.id}`;
          const n = seen.get(pair) ?? 0;
          seen.set(pair, n + 1);
          sites.push({ ref: `${pair}#${n}`, from: from.id, to: to.id, arrow: single ? arrow : null });
        }
      }
    }
  }
  return sites;
}

/** Add lines under a node's own label text, keeping its shape. */
function nodeLabelEdit(source: string, node: FlowNode, lines: readonly string[]): LintEdit | null {
  const shape = node.shape;
  if (!shape || shape.labelFrom == null || shape.labelTo == null) return null;
  const added = lines.map(escapeLabel).join("<br/>");
  if (shape.meta) return { from: shape.labelTo, to: shape.labelTo, insert: `<br/>${added}` };
  const raw = source.slice(shape.labelFrom, shape.labelTo);
  const text = raw.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    const inner = text.slice(1, -1);
    const close = shape.labelFrom + raw.lastIndexOf('"');
    if (inner.startsWith("`") && inner.endsWith("`") && inner.length >= 2) {
      return { from: close - 1, to: close - 1, insert: `\n${lines.join("\n")}` };
    }
    return { from: close, to: close, insert: `<br/>${added}` };
  }
  const own = text ? `${text.replace(/"/g, "#quot;")}<br/>` : "";
  return { from: shape.labelFrom, to: shape.labelTo, insert: `"${own}${added}"` };
}

/** Put lines on a link, after any text the link already has. */
function arrowLabelEdit(arrow: FlowArrow, lines: readonly string[]): LintEdit | null {
  const added = lines.map(escapeLabel).join("<br/>");
  const text = arrow.text;
  let base = text;
  let existing = "";
  const piped = /^([^|]+)\|([\s\S]*)\|$/.exec(text);
  const inline = /^--\s+([\s\S]*?)\s+(-->|---)$/.exec(text);
  if (piped) {
    base = piped[1] ?? text;
    existing = (piped[2] ?? "").trim();
  } else if (inline) {
    base = inline[2] ?? "-->";
    existing = (inline[1] ?? "").trim();
  }
  if (base.trim() === "~~~" || !/^[<ox]?[-=.~]+[>ox]?$/.test(base.trim())) return null;
  let merged: string;
  if (existing.length >= 2 && existing.startsWith('"') && existing.endsWith('"')) {
    const inner = existing.slice(1, -1);
    merged = inner.startsWith("`") && inner.endsWith("`") && inner.length >= 2 ? `${inner.slice(0, -1)}\n${lines.join("\n")}\`` : `${inner}<br/>${added}`;
  } else {
    merged = existing ? `${existing.replace(/"/g, "#quot;")}<br/>${added}` : added;
  }
  return { from: arrow.from, to: arrow.to, insert: `${base.trim()}|"${merged}"|` };
}

/** Document text is free text. Keep quotes, angle brackets, and pipes from ending the label. */
export function escapeLabel(text: string): string {
  return text.replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;").replace(/\|/g, "#124;");
}
