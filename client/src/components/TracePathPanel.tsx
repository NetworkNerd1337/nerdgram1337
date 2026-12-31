import { useEffect, useId, useMemo, useRef, useState } from "react";
import { readDataSource } from "../../../server/src/diagramData.ts";
import { parseRouteTables } from "../../../server/src/routing/ipRoute.ts";
import { readLinkState } from "../../../server/src/routing/linkState.ts";
import { traceLinkState, traceLinks, traceRoute, type LinkTrace, type RouteTrace, type SpfTrace, type TraceHop } from "../../../server/src/routing/trace.ts";
import { api } from "../api";
import { registerCommands } from "../lib/commands";
import { diagramConfigKey, parseDiagram } from "../lib/frontMatter";
import type { AstFacts } from "../../../server/src/diagramLint.ts";
import { readAstFacts } from "../lib/mermaidFacts";
import { inspectMermaid } from "../lib/mermaidRender";
import type { NodeMatch } from "../lib/nodeFind";
import { previewNode } from "../lib/previewMarks";
import { hopsWithNotes, markTrace, shownTraceLinks } from "../lib/tracePreview";

type TraceResult = RouteTrace | LinkTrace | SpfTrace;

export function TracePathPanel({
  source,
  path,
  previewRef,
  svgMark,
  routeText,
  edges,
  open: openProp,
  onOpenChange,
  showButton = true,
}: {
  source: string;
  path: string;
  previewRef: { current: HTMLElement | null };
  svgMark: string;
  /** Set in tests. Undefined reads the diagram's route sidecar. */
  routeText?: string;
  /** Set in tests. Undefined reads the edges from the Mermaid parse. */
  edges?: { from: string; to: string }[];
  /** Controlled open state. Omit it and the panel keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** False when a parent menu owns the Trace path entry. */
  showButton?: boolean;
}) {
  const flowchart = diagramConfigKey(parseDiagram(source).body) === "flowchart";
  const [facts, setFacts] = useState<AstFacts | null>(null);
  const nodes = useMemo(
    () => (facts?.nodes ?? []).map((node) => ({ id: node.id, label: node.label?.trim() || node.id })),
    [facts],
  );

  useEffect(() => {
    if (!flowchart) return;
    let cancelled = false;
    void inspectMermaid(source).then(
      (result) => {
        if (cancelled) return;
        const next = result.ok ? readAstFacts(result.diagram) : null;
        setFacts(next && next.kind === "flowchart" ? next : null);
      },
      () => {
        if (!cancelled) setFacts(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [flowchart, source]);
  const [internalOpen, setInternalOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const open = onOpenChange ? Boolean(openProp) : internalOpen;
  const openState = useRef(open);
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    openState.current = open;
    onOpenChangeRef.current = onOpenChange;
  });
  const setOpen = (next: boolean | ((current: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(openState.current) : next;
    if (onOpenChangeRef.current) onOpenChangeRef.current(value);
    else setInternalOpen(value);
  };
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [held, setHeld] = useState<{ path: string; result: TraceResult; edges: { from: string; to: string }[] } | null>(null);
  const active = held?.path === path ? held : null;

  useEffect(() => {
    if (!flowchart) return;
    return registerCommands([
      {
        id: "editor.tracePath",
        title: "Trace path",
        section: "Editor",
        keywords: ["route", "from", "to", "path"],
        order: 166,
        when: (ctx) => ctx.route === "editor",
        run: () => {
          const value = !openState.current;
          if (onOpenChangeRef.current) onOpenChangeRef.current(value);
          else setInternalOpen(value);
        },
      },
    ]);
  }, [flowchart]);

  useEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    root.querySelectorAll(".is-trace-end").forEach((element) => element.classList.remove("is-trace-end"));
    if (!active) {
      root.querySelectorAll(".is-traced, .is-untraced").forEach((element) => {
        element.classList.remove("is-traced", "is-untraced");
      });
    } else {
      const nodeIds = new Set(active.result.hops.map((hop) => hop.nodeId).filter(Boolean));
      const edgeKeys = new Set(
        active.result.mode === "link"
          ? active.result.edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`)
          : edgesOnRoute(active.edges, active.result.hops),
      );
      if (active.result.mode === "link" && active.result.status === "none") {
        markTrace(root, nodes, active.edges, null, null);
      } else {
        markTrace(root, nodes, active.edges, nodeIds, edgeKeys);
      }
    }
    for (const id of [fromId, toId]) {
      if (!id) continue;
      previewNode(root, id)?.classList.add("is-trace-end");
    }
  }, [active, fromId, nodes, previewRef, svgMark, toId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setHeld(null);
      setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  if (!flowchart) return null;

  const run = async () => {
    if (!fromId || !toId) return;
    const parsed = facts ?? (await diagramFacts(source));
    const diagram = edges ?? parsed?.edges ?? [];
    const used: AstFacts = { kind: "flowchart", nodes: parsed?.nodes ?? [], edges: diagram };
    const routed = await routingTrace(source, path, routeText, fromId, toId);
    const result = routed ?? traceLinks(diagram, fromId, toId, shownTraceLinks(source, path, used));
    setHeld({ path, result, edges: diagram });
    try {
      localStorage.setItem("nerdgram.tracePath", JSON.stringify({ path, hops: result.hops.map((hop) => hop.nodeId).filter(Boolean) }));
    } catch {
      // The diagram highlight is optional when storage is blocked.
    }
  };

  const clear = () => {
    setHeld(null);
    try {
      localStorage.removeItem("nerdgram.tracePath");
    } catch {
      // The stored highlight expires with this page when storage is blocked.
    }
    setFromQuery("");
    setToQuery("");
    setFromId("");
    setToId("");
  };

  const listed = active ? hopsWithNotes(active.result.hops, active.edges) : [];

  const dismiss = () => setOpen(false);

  return (
    <div className="trace-path" ref={rootRef}>
      {showButton ? (
        <button type="button" className={`btn btn-ghost${open ? " is-active" : ""}`} aria-expanded={open} onClick={() => setOpen((current) => !current)}>
          Trace path
        </button>
      ) : null}
      {open ? (
        <div className="trace-panel" role="group" aria-label="Trace path">
          <div className="trace-body">
          <NodePick label="From" query={fromQuery} onQuery={setFromQuery} nodes={nodes} selected={fromId} onSelect={setFromId} />
          <NodePick label="To" query={toQuery} onQuery={setToQuery} nodes={nodes} selected={toId} onSelect={setToId} />
          {active ? (
            <div className="trace-result">
              <p>
                {active.result.mode === "route"
                  ? "Route-table walk. This reflects routing data only, not ACLs, PBR, NAT, or other policy. "
                  : ""}
                {active.result.message}
              </p>
              {listed.length > 0 ? (
                <ol>
                  {listed.map((hop, index) => (
                    <li key={`${hop.nodeId}-${index}`}>
                      {hopTitle(hop, active.result.mode, nodes)}
                      {hop.prefix ? ` — ${hop.prefix}` : ""}
                      {hop.protocol ? ` ${hop.protocol}` : ""}
                      {hop.nextHop ? ` via ${hop.nextHop}` : ""}
                      {hop.cost != null ? ` cost ${hop.cost}` : ""}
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
          <div className="trace-actions">
            <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={!fromId || !toId}>
              Trace
            </button>
            <button type="button" className="btn btn-ghost" onClick={clear}>
              Clear
            </button>
            <button type="button" className="btn btn-ghost" onClick={dismiss}>
              Cancel
            </button>
          </div>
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
  const listId = useId();
  const [cursor, setCursor] = useState(0);
  const needle = query.trim().toLowerCase();
  const matches = nodes.filter((node) => !needle || `${nodeLabel(node)} ${node.id}`.toLowerCase().includes(needle));
  const shown = Math.min(cursor, Math.max(0, matches.length - 1));

  const choose = (node: NodeMatch) => {
    onSelect(node.id);
    onQuery(nodeLabel(node));
    setCursor(Math.max(0, matches.findIndex((item) => item.id === node.id)));
  };

  const typeQuery = (value: string) => {
    onQuery(value);
    setCursor(0);
    // A whole name or ID picks its node. A name that several nodes share needs a choice from the list.
    const typed = value.trim().toLowerCase();
    const named = nodes.filter((node) => nodeLabel(node).toLowerCase() === typed);
    const exact = nodes.find((node) => node.id === value.trim()) ?? (named.length === 1 ? named[0] : undefined);
    if (exact) {
      onSelect(exact.id);
      return;
    }
    const current = nodes.find((node) => node.id === selected);
    if (!current) return;
    if (value !== nodeLabel(current) && value !== current.id) onSelect("");
  };

  return (
    <div className="trace-pick">
      <label htmlFor={`${listId}-input`}>{label}</label>
      <input
        id={`${listId}-input`}
        aria-label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={matches[shown] ? `${listId}-${matches[shown].id}` : undefined}
        value={query}
        onChange={(event) => typeQuery(event.target.value)}
        onKeyDown={(event) => {
          if (matches.length === 0) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setCursor((current) => Math.min(matches.length - 1, Math.min(current, matches.length - 1) + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setCursor((current) => Math.max(0, Math.min(current, matches.length - 1) - 1));
          } else if (event.key === "Enter" && matches[shown]) {
            event.preventDefault();
            choose(matches[shown]);
          }
        }}
      />
      <ul id={listId} role="listbox" aria-label={`${label} nodes`}>
        {matches.map((node, index) => {
          const name = nodeLabel(node);
          const showId = name !== node.id;
          const pressed = selected === node.id;
          return (
            <li key={node.id} role="presentation">
              <button
                type="button"
                id={`${listId}-${node.id}`}
                role="option"
                className={`trace-chip${pressed ? " is-selected" : ""}${index === shown ? " is-active" : ""}`}
                aria-selected={pressed}
                aria-pressed={pressed}
                data-node-id={node.id}
                onMouseEnter={() => setCursor(index)}
                onClick={() => choose(node)}
              >
                <span>{name}</span>
                {showId ? <span className="trace-chip-id">{node.id}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function nodeLabel(node: NodeMatch): string {
  const label = node.label.trim();
  return label || node.id;
}

async function diagramFacts(source: string): Promise<AstFacts | null> {
  try {
    const inspected = await inspectMermaid(source);
    if (!inspected.ok) return null;
    const facts = readAstFacts(inspected.diagram);
    return facts && facts.kind === "flowchart" ? facts : null;
  } catch {
    return null;
  }
}

async function routingTrace(
  source: string,
  path: string,
  routeText: string | undefined,
  fromId: string,
  toId: string,
): Promise<RouteTrace | SpfTrace | null> {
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
  if (data.routeReader === "ospf" || data.routeReader === "bgp-ls") {
    const linked = readLinkState(text);
    return linked.ok ? traceLinkState(linked.graph, fromId, toId) : null;
  }
  const parsed = parseRouteTables(text, { localDevice: data.localDevice, hosts: data.hosts });
  return parsed.ok ? traceRoute(parsed.tables, fromId, toId) : null;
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
