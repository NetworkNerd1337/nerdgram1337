import { endpointText, fieldValue, type CableMapDocument, type CableRun } from "./model.js";

export type TraceStep = {
  role: string;
  place: string;
  detail: string;
  runId: string;
};

export type RackPort = {
  port: string;
  status: string;
  media: string;
  label: string;
  runId: string;
};

export type RackPanel = {
  key: string;
  building: string;
  room: string;
  rack: string;
  panel: string;
  ports: RackPort[];
};

function safe(value: string): string {
  return value.replace(/[<>#"[\]{}\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function nodeLabel(parts: string[]): string {
  return safe(parts.filter(Boolean).join(" ")) || "Open";
}

export function connectionMermaid(doc: CableMapDocument, theme: "light" | "dark" = "light"): string {
  const mermaidTheme = theme === "dark" ? "dark" : "neutral";
  if (doc.runs.length === 0) {
    return `---\nconfig:\n  theme: ${mermaidTheme}\n---\nflowchart LR\n  empty["No cable runs yet"]\n`;
  }
  const lines = ["---", "config:", `  theme: ${mermaidTheme}`, "---", "flowchart LR"];
  const rooms = new Map<string, { id: string; nodes: string[] }>();
  const ends = new Map<string, string>();
  let roomCount = 0;
  let nodeCount = 0;
  const idFor = (endKey: string, room: string, label: string) => {
    const existing = ends.get(endKey);
    if (existing) return existing;
    const id = `n${nodeCount++}`;
    ends.set(endKey, id);
    const roomId = rooms.get(room) ?? { id: `room${roomCount++}`, nodes: [] };
    roomId.nodes.push(`    ${id}["${label}"]`);
    rooms.set(room, roomId);
    return id;
  };
  const edges: string[] = [];
  doc.runs.forEach((run) => {
    const sourceRoom = safe(run.source.room || run.source.building || "Source");
    const destRoom = safe(run.destination.room || run.destination.outlet || run.destination.building || "Destination");
    const sourceId = idFor(
      `s:${run.id}`,
      sourceRoom,
      nodeLabel([run.source.panel || run.source.room, run.source.port]),
    );
    const destId = idFor(
      `d:${run.id}`,
      destRoom,
      nodeLabel([run.destination.panel || run.destination.outlet, run.destination.port]),
    );
    const caption = safe([run.label, run.media, run.length].filter(Boolean).join(" · "));
    edges.push(`  ${sourceId} -->|${caption ? `"${caption}"` : "run"}| ${destId}`);
  });
  for (const [name, room] of rooms) {
    lines.push(`  subgraph ${room.id}["${name}"]`);
    lines.push(...room.nodes);
    lines.push("  end");
  }
  lines.push(...edges);
  return `${lines.join("\n")}\n`;
}

export function hierarchyMarkdown(doc: CableMapDocument): string {
  const lines = [`# ${safe(doc.name) || "Cable plant"}`];
  const tree = new Map<string, Map<string, Map<string, Map<string, CableRun[]>>>>();
  for (const run of doc.runs) {
    const building = run.source.building || run.destination.building || "Site";
    const room = run.source.room || run.destination.room || "Room";
    const rack = run.source.rack || run.destination.rack || "Rack";
    const panel = run.source.panel || run.destination.panel || run.destination.outlet || "Panel";
    const rooms = tree.get(building) ?? new Map();
    const racks = rooms.get(room) ?? new Map();
    const panels = racks.get(rack) ?? new Map();
    const list = panels.get(panel) ?? [];
    list.push(run);
    panels.set(panel, list);
    racks.set(rack, panels);
    rooms.set(room, racks);
    tree.set(building, rooms);
  }
  if (tree.size === 0) {
    lines.push("## No cable runs yet");
    return `${lines.join("\n")}\n`;
  }
  for (const [building, rooms] of tree) {
    lines.push(`## ${building}`);
    for (const [room, racks] of rooms) {
      lines.push(`### ${room}`);
      for (const [rack, panels] of racks) {
        lines.push(`#### ${rack}`);
        for (const [panel, runs] of panels) {
          lines.push(`##### ${panel}`);
          for (const run of runs) {
            const port = run.source.port || run.destination.port || run.destination.outlet || "port";
            lines.push(`###### ${port} — ${run.label || run.id}`);
          }
        }
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

function place(run: CableRun, side: "source" | "destination"): string {
  const end = side === "source" ? run.source : run.destination;
  return endpointText(end) || (side === "source" ? "Source" : "Destination");
}

export function traceCable(doc: CableMapDocument, query: string): { steps: TraceStep[]; warning: string } {
  const needle = query.trim().toLowerCase();
  if (!needle) return { steps: [], warning: "Choose a cable or a port to trace." };
  const start = doc.runs.find((run) => {
    if (run.label.toLowerCase() === needle || run.id.toLowerCase() === needle) return true;
    const blob = `${run.label} ${endpointText(run.source)} ${endpointText(run.destination)}`.toLowerCase();
    return blob.includes(needle);
  });
  if (!start) return { steps: [], warning: `No cable matches “${query.trim().slice(0, 80)}”.` };
  const steps: TraceStep[] = [];
  const used = new Set<string>();
  let current: CableRun | undefined = start;
  let guard = 0;
  while (current && guard < 12) {
    guard += 1;
    used.add(current.id);
    const trunk = current.trunkId ? doc.trunks.find((item) => item.id === current?.trunkId) : undefined;
    steps.push({
      role: "Source",
      place: place(current, "source"),
      detail: current.source.port ? `Port ${current.source.port}` : "Start",
      runId: current.id,
    });
    steps.push({
      role: trunk ? "Trunk" : "Cable",
      place: current.label || current.id,
      detail: [current.media, current.length, trunk ? `${trunk.label} strand ${current.strand}` : ""].filter(Boolean).join(" · "),
      runId: current.id,
    });
    steps.push({
      role: "Destination",
      place: place(current, "destination"),
      detail: current.destination.outlet ? `Outlet ${current.destination.outlet}` : current.destination.port ? `Port ${current.destination.port}` : "End",
      runId: current.id,
    });
    const destPanel = current.destination.panel.trim().toLowerCase();
    const destPort = current.destination.port.trim().toLowerCase();
    current = doc.runs.find((run) => {
      if (used.has(run.id)) return false;
      return run.source.panel.trim().toLowerCase() === destPanel && destPanel !== "" && run.source.port.trim().toLowerCase() === destPort && destPort !== "";
    });
  }
  return { steps, warning: "" };
}

export function rackLayout(doc: CableMapDocument): RackPanel[] {
  const panels = new Map<string, RackPanel>();
  const add = (run: CableRun, side: "source" | "destination") => {
    const end = side === "source" ? run.source : run.destination;
    if (!end.panel.trim() && !end.port.trim()) return;
    const key = [end.building, end.room, end.rack, end.panel].join("|").toLowerCase();
    const panel = panels.get(key) ?? {
      key,
      building: end.building,
      room: end.room,
      rack: end.rack,
      panel: end.panel || "Panel",
      ports: [],
    };
    const port = end.port || end.outlet;
    if (port && !panel.ports.some((item) => item.port === port && item.runId === run.id)) {
      panel.ports.push({ port, status: run.status || "planned", media: run.media, label: run.label, runId: run.id });
    }
    panels.set(key, panel);
  };
  for (const run of doc.runs) {
    add(run, "source");
    add(run, "destination");
  }
  for (const panel of panels.values()) {
    panel.ports.sort((a, b) => a.port.localeCompare(b.port, undefined, { numeric: true }));
  }
  return [...panels.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function searchBlob(doc: CableMapDocument): string {
  return [doc.name, ...doc.runs.flatMap((run) => [run.label, fieldValue(run, "source.room"), fieldValue(run, "destination.outlet"), run.notes])].join(" ");
}
