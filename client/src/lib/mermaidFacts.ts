import type { AstFacts } from "../../../server/src/diagramLint.ts";

/**
 * Read the node and edge lists from Mermaid's parsed model, the value
 * `mermaid.prepare(text)` returns. Flowchart, sequence, and state diagrams
 * have those lists. Other diagram types, and a model this version doesn't
 * recognize, return null so the text rules stand on their own.
 */
export function readAstFacts(prepared: unknown): AstFacts | null {
  if (!prepared || typeof prepared !== "object") return null;
  const model = modelOf(prepared);
  if (!model) return null;
  const kind = diagramKind(prepared);
  if (kind === "flowchart") return flowchartFacts(model);
  if (kind === "sequence") return sequenceFacts(model);
  if (kind === "state") return stateFacts(model);
  return null;
}

function modelOf(prepared: object): Record<string, unknown> | null {
  const parse = (prepared as { parse?: unknown }).parse;
  if (!parse || typeof parse !== "object") return null;
  const model = (parse as { model?: unknown }).model;
  return model && typeof model === "object" ? (model as Record<string, unknown>) : null;
}

function diagramKind(prepared: object): AstFacts["kind"] {
  const raw = (prepared as { diagramType?: unknown }).diagramType;
  const type = typeof raw === "string" ? raw.toLowerCase() : "";
  if (type.includes("flowchart") || type === "graph") return "flowchart";
  if (type.includes("sequence")) return "sequence";
  if (type.includes("state")) return "state";
  return "other";
}

function flowchartFacts(model: Record<string, unknown>): AstFacts | null {
  const nodes = list(model.vertices).flatMap((value) => {
    const id = stringField(value, "id");
    if (!id) return [];
    const text = stringField(value, "text");
    return [{ id, label: text && text !== id ? text : null }];
  });
  const edges = list(model.edges).flatMap((value) => {
    const from = stringField(value, "start");
    const to = stringField(value, "end");
    if (!from || !to) return [];
    return [{ from, to }];
  });
  if (nodes.length === 0 && edges.length === 0) return null;
  return { kind: "flowchart", nodes, edges };
}

function sequenceFacts(model: Record<string, unknown>): AstFacts | null {
  const nodes = list(model.participants).flatMap((value) => {
    const id = stringField(value, "id");
    if (!id) return [];
    const label = stringField(value, "label");
    return [{ id, label: label && label !== id ? label : id }];
  });
  const edges: { from: string; to: string }[] = [];
  collectMessages(model.statements, edges, 0);
  if (nodes.length === 0 && edges.length === 0) return null;
  return { kind: "sequence", nodes, edges };
}

/** Messages sit at the top level and in the sections of loop, alt, opt, par, and other blocks. */
function collectMessages(value: unknown, out: { from: string; to: string }[], depth: number): void {
  if (depth > 32) return;
  for (const item of list(value)) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (record.kind === "message") {
      const from = stringField(record, "from");
      const to = stringField(record, "to");
      if (from && to) out.push({ from, to });
      continue;
    }
    for (const child of Object.values(record)) {
      if (Array.isArray(child)) collectMessages(child, out, depth + 1);
    }
  }
}

function stateFacts(model: Record<string, unknown>): AstFacts | null {
  const pseudo = new Set<string>();
  const nodes = list(model.states).flatMap((value) => {
    const id = stringField(value, "id");
    if (!id) return [];
    const kind = stringField(value, "kind");
    if (id === "[*]" || kind === "start" || kind === "end") {
      pseudo.add(id);
      return [];
    }
    const descriptions = value && typeof value === "object" ? (value as { descriptions?: unknown }).descriptions : null;
    const label = Array.isArray(descriptions) && typeof descriptions[0] === "string" ? descriptions[0] : null;
    return [{ id, label }];
  });
  const edges = list(model.transitions).flatMap((value) => {
    const from = stringField(value, "from");
    const to = stringField(value, "to");
    if (!from || !to || pseudo.has(from) || pseudo.has(to)) return [];
    return [{ from, to }];
  });
  if (nodes.length === 0 && edges.length === 0) return null;
  return { kind: "state", nodes, edges };
}

function list(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value instanceof Map) return [...value.values()];
  return [];
}

function stringField(value: unknown, key: string): string | null {
  if (!value || typeof value !== "object" || !(key in value)) return null;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.trim() ? field : null;
}
