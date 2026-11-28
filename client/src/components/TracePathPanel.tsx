import { useEffect, useMemo, useState } from "react";
import { readDataSource } from "../../../server/src/diagramData.ts";
import { parseRouteTables, type RouteTables } from "../../../server/src/routing/ipRoute.ts";
import { traceLinks, traceRoute, type LinkTrace, type RouteTrace, type TraceHop } from "../../../server/src/routing/trace.ts";
import { api } from "../api";
import { diagramConfigKey, parseDiagram } from "../lib/frontMatter";
import { readAstFacts } from "../lib/mermaidFacts";
import { inspectMermaid } from "../lib/mermaidRender";
import { flowchartNodes, type NodeMatch } from "../lib/nodeFind";
import { hopsWithNotes, markTrace, shownTraceLinks } from "../lib/tracePreview";

type TraceResult = RouteTrace | LinkTrace;

export function TracePathPanel({
  source,
  path,
  previewRef,
  svgMark,
  routeText,
  edges,
}: {
  source: string;
  path: string;
  previewRef: { current: HTMLElement | null };
  svgMark: string;
  /** Set in tests. Undefined reads the diagram's route sidecar. */
  routeText?: string;
  /** Set in tests. Undefined reads the edges from the Mermaid parse. */
  edges?: { from: string; to: string }[];
}) {
  const flowchart = diagramConfigKey(parseDiagram(source).body) === "flowchart";
  const nodes = useMemo(() => flowchartNodes(source), [source]);
  const [open, setOpen] = useState(false);
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [held, setHeld] = useState<{ path: string; result: TraceResult; edges: { from: string; to: string }[] } | null>(null);
  const active = held?.path === path ? held : null;

  useEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    if (!active) {
      root.querySelectorAll(".is-traced, .is-untraced").forEach((element) => {
        element.classList.remove("is-traced", "is-untraced");
      });
      return;
    }
    const nodeIds = new Set(active.result.hops.map((hop) => hop.nodeId).filter(Boolean));
    const edgeKeys = new Set(
      active.result.mode === "link"
        ? active.result.edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`)
        : edgesOnRoute(active.edges, active.result.hops),
    );
    if (active.result.mode === "link" && active.result.status === "none") {
      markTrace(root, nodes, active.edges, null, null);
      return;
    }
    markTrace(root, nodes, active.edges, nodeIds, edgeKeys);
  }, [active, nodes, previewRef, svgMark]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setHeld(null);
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!flowchart) return null;

  const run = async () => {
    if (!fromId || !toId) return;
    const diagram = edges ?? (await diagramEdges(source));
    const tables = await routingTables(source, path, routeText);
    const routed = tables ? traceRoute(tables, fromId, toId) : null;
    const result = routed ?? traceLinks(diagram, fromId, toId, shownTraceLinks(source, path, diagram));
    setHeld({ path, result, edges: diagram });
  };

  const listed = active ? hopsWithNotes(active.result.hops, active.edges) : [];

  return (
    <div className="trace-path">
      <button type="button" className={`btn btn-ghost${open ? " is-active" : ""}`} aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        Trace path
      </button>
      {open ? (
        <div className="trace-panel" role="group" aria-label="Trace path">
          <NodePick label="From" query={fromQuery} onQuery={setFromQuery} nodes={nodes} selected={fromId} onSelect={setFromId} />
          <NodePick label="To" query={toQuery} onQuery={setToQuery} nodes={nodes} selected={toId} onSelect={setToId} />
          <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={!fromId || !toId}>
            Trace
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setHeld(null);
            }}
          >
            Clear
          </button>
          {active ? (
            <div className="trace-result">
              <p>{active.result.message}</p>
              {listed.length > 0 ? (
                <ol>
                  {listed.map((hop, index) => (
                    <li key={`${hop.nodeId}-${index}`}>
                      {hopTitle(hop, active.result.mode, nodes)}
                      {hop.prefix ? ` — ${hop.prefix}` : ""}
                      {hop.protocol ? ` ${hop.protocol}` : ""}
                      {hop.nextHop ? ` via ${hop.nextHop}` : ""}
                      {hop.port ? ` — ${hop.port}` : ""}
                      {hop.vlan ? ` VLAN ${hop.vlan}` : ""}
                      {hop.note ? ` — ${hop.note}` : ""}
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function hopTitle(hop: TraceHop, mode: TraceResult["mode"], nodes: readonly NodeMatch[]): string {
  if (mode !== "link") return hop.label;
  const match = nodes.find((node) => node.id === hop.nodeId);
  const label = match?.label?.trim() || hop.label;
  return `${label} (${hop.nodeId})`;
}

function NodePick({
  label,
  query,
  onQuery,
  nodes,
  selected,
  onSelect,
}: {
  label: string;
  query: string;
  onQuery: (value: string) => void;
  nodes: NodeMatch[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const needle = query.trim().toLowerCase();
  const matches = nodes.filter((node) => !needle || `${node.label} ${node.id}`.toLowerCase().includes(needle));
  return (
    <label className="trace-pick">
      {label}
      <input aria-label={label} value={query} onChange={(event) => onQuery(event.target.value)} />
      <ul>
        {matches.map((node) => (
          <li key={node.id}>
            <button type="button" aria-pressed={selected === node.id} onClick={() => onSelect(node.id)}>
              {node.label} <span>{node.id}</span>
            </button>
          </li>
        ))}
      </ul>
    </label>
  );
}

async function diagramEdges(source: string): Promise<{ from: string; to: string }[]> {
  try {
    const inspected = await inspectMermaid(source);
    if (!inspected.ok) return [];
    return readAstFacts(inspected.diagram)?.edges ?? [];
  } catch {
    return [];
  }
}

async function routingTables(source: string, path: string, routeText: string | undefined): Promise<RouteTables | null> {
  const data = readDataSource(source);
  if (!data || data.format !== "route") return null;
  let text = routeText;
  if (text === undefined) {
    try {
      text = (await api.readDiagramSidecar(path)).content;
    } catch {
      return null;
    }
  }
  const parsed = parseRouteTables(text, { localDevice: data.localDevice, hosts: data.hosts });
  return parsed.ok ? parsed.tables : null;
}

function edgesOnRoute(edges: readonly { from: string; to: string }[], hops: { nodeId: string }[]): string[] {
  const wanted = new Set<string>();
  for (let index = 1; index < hops.length; index += 1) {
    const left = hops[index - 1]?.nodeId;
    const right = hops[index]?.nodeId;
    if (left && right) {
      wanted.add([left, right].sort().join("|"));
    }
  }
  const seen = new Map<string, number>();
  const keys: string[] = [];
  for (const edge of edges) {
    const pair = `${edge.from}>${edge.to}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    if (wanted.has([edge.from, edge.to].sort().join("|"))) keys.push(`${edge.from}>${edge.to}#${n}`);
  }
  return keys;
}
