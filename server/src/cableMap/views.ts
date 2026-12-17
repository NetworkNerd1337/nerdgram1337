import { endpointText, fieldValue, type CableEnd, type CableMapDocument, type CableRun } from "./model.js";
import { fiberSearchText } from "./fiber.js";
import { escapeXml } from "./svg.js";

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

function placeKey(end: CableEnd): string {
  const device = (end.panel || end.outlet || "open").trim().toLowerCase();
  return [end.building, end.room, end.rack, device].map((part) => part.trim().toLowerCase()).join("|");
}

function nodeLabel(parts: string[]): string {
  return safe(parts.filter(Boolean).join(" ")) || "Open";
}

export function connectionMermaid(doc: CableMapDocument, theme: "light" | "dark" = "light"): string {
  const mermaidTheme = theme === "dark" ? "dark" : "neutral";
  if (doc.runs.length === 0) {
    return `---\nconfig:\n  theme: ${mermaidTheme}\n  flowchart:\n    htmlLabels: false\n---\nflowchart LR\n  empty["No cable runs yet"]\n`;
  }
  const lines = ["---", "config:", `  theme: ${mermaidTheme}`, "  flowchart:", "    htmlLabels: false", "---", "flowchart LR"];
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
    const sourceId = idFor(placeKey(run.source), sourceRoom, nodeLabel([run.source.panel || run.source.outlet || run.source.room || "Source"]));
    const destId = idFor(placeKey(run.destination), destRoom, nodeLabel([run.destination.panel || run.destination.outlet || run.destination.room || "Destination"]));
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

/** User text in Markmap must be plain. Markdown punctuation cannot become a link or an image. */
export function escapeHierarchyText(value: string): string {
  let next = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31)) continue;
    if ("\\`!*_[]()&<>\"'".includes(char)) {
      next += `&#${code};`;
      continue;
    }
    next += char;
  }
  return next.replace(/:\/\//g, ":&#47;&#47;");
}

/** Above this, the live connection view is a plain SVG. Mermaid layout of hundreds of runs is too slow. */
export const CONNECTION_MERMAID_LIMIT = 48;

export function connectionFastSvg(doc: CableMapDocument): string {
  const width = 960;
  const rowH = 28;
  const height = Math.max(160, 56 + doc.runs.length * rowH);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="#f3f6f4"/>`,
    `<text x="16" y="28" fill="#1c2420" font-family="sans-serif" font-size="16">${escapeXml(doc.name || "Connection")} (${doc.runs.length} runs)</text>`,
  ];
  doc.runs.forEach((run, index) => {
    const y = 56 + index * rowH;
    const label = [run.label, run.source.panel, run.source.port, run.destination.panel || run.destination.outlet, run.destination.port, run.media]
      .filter(Boolean)
      .join("  ·  ");
    parts.push(`<text x="16" y="${y}" fill="#1c2420" font-family="sans-serif" font-size="13">${escapeXml(label)}</text>`);
  });
  parts.push("</svg>");
  return parts.join("");
}

export function hierarchyMarkdown(doc: CableMapDocument): string {
  const lines = [`# ${escapeHierarchyText(doc.name) || "Cable plant"}`];
  const tree = new Map<string, Map<string, Map<string, Map<string, CableRun[]>>>>();
  for (const run of doc.runs) {
    const building = escapeHierarchyText(run.source.building || run.destination.building || "Site");
    const room = escapeHierarchyText(run.source.room || run.destination.room || "Room");
    const rack = escapeHierarchyText(run.source.rack || run.destination.rack || "Rack");
    const panel = escapeHierarchyText(run.source.panel || run.destination.panel || run.destination.outlet || "Panel");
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
            const port = escapeHierarchyText(run.source.port || run.destination.port || run.destination.outlet || "port");
            lines.push(`###### ${port} — ${escapeHierarchyText(run.label || run.id)}`);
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

function endKey(end: CableEnd): string {
  return [end.building, end.floor, end.room, end.rack, end.panel, end.port].map((part) => part.trim().toLowerCase()).join("|");
}

function samePlace(left: CableEnd, right: CableEnd): boolean {
  if (!left.panel.trim() || !left.port.trim()) return false;
  return endKey(left) === endKey(right);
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
  const before: CableRun[] = [];
  const after: CableRun[] = [];
  const used = new Set<string>([start.id]);
  let backward: CableRun | undefined = start;
  for (let guard = 0; guard < 12; guard += 1) {
    const previous = doc.runs.find((run) => !used.has(run.id) && samePlace(run.destination, backward!.source));
    if (!previous) break;
    used.add(previous.id);
    before.unshift(previous);
    backward = previous;
  }
  let forward: CableRun | undefined = start;
  for (let guard = 0; guard < 12; guard += 1) {
    const next = doc.runs.find((run) => !used.has(run.id) && samePlace(forward!.destination, run.source));
    if (!next) break;
    used.add(next.id);
    after.push(next);
    forward = next;
  }
  const steps = [...before, start, ...after].flatMap((run) => stepsFor(doc, run));
  return { steps, warning: "" };
}

function stepsFor(doc: CableMapDocument, run: CableRun): TraceStep[] {
  const trunk = run.trunkId ? doc.trunks.find((item) => item.id === run.trunkId) : undefined;
  return [
    {
      role: "Source",
      place: place(run, "source"),
      detail: run.source.port ? `Port ${run.source.port}` : "Start",
      runId: run.id,
    },
    {
      role: trunk ? "Trunk" : "Cable",
      place: run.label || run.id,
      detail: [run.media, run.length, trunk ? `${trunk.label} strand ${run.strand}` : ""].filter(Boolean).join(" · "),
      runId: run.id,
    },
    {
      role: "Destination",
      place: place(run, "destination"),
      detail: run.destination.outlet ? `Outlet ${run.destination.outlet}` : run.destination.port ? `Port ${run.destination.port}` : "End",
      runId: run.id,
    },
  ];
}

export function traceSvg(doc: CableMapDocument, query: string): string {
  const result = traceCable(doc, query);
  const lines = result.warning ? [result.warning] : result.steps.map((step) => `${step.role}: ${step.place} ${step.detail}`);
  return textSvg(doc.name || "Trace", lines);
}

function textSvg(title: string, lines: string[]): string {
  const height = Math.max(160, 56 + lines.length * 22);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}">`,
    `<rect width="100%" height="100%" fill="#f3f6f4"/>`,
    `<text x="16" y="28" fill="#1c2420" font-family="sans-serif" font-size="16">${escapeXml(title)}</text>`,
  ];
  lines.forEach((line, index) => {
    parts.push(`<text x="16" y="${56 + index * 22}" fill="#1c2420" font-family="sans-serif" font-size="14">${escapeXml(line)}</text>`);
  });
  parts.push("</svg>");
  return parts.join("");
}

const PREVIEW_RUN_CAP = 48;
const PREVIEW_LINE_CAP = 8;

/** A short SVG for a dashboard card. Large maps stay a summary, not one line per run. */
export function cablePreviewSvg(doc: CableMapDocument): string {
  const title = doc.name.trim() || "Cable map";
  const lines = [title];
  if (doc.runs.length === 0) {
    lines.push("No cable runs yet");
  } else if (doc.runs.length > PREVIEW_RUN_CAP) {
    lines.push(`${doc.runs.length} runs`);
    const places = new Set<string>();
    for (const run of doc.runs) {
      const place = [run.source.building, run.source.room].map((part) => part.trim()).filter(Boolean).join(" ");
      if (place) places.add(place);
      if (places.size >= 4) break;
    }
    for (const place of places) lines.push(place);
    lines.push("Summary");
  } else {
    const places = new Set<string>();
    for (const run of doc.runs) {
      const place = [run.source.building, run.source.room, run.source.panel || run.destination.outlet]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" · ");
      if (!place || places.has(place)) continue;
      places.add(place);
      lines.push(place);
      if (lines.length >= PREVIEW_LINE_CAP) break;
    }
    if (lines.length === 1) lines.push(`${doc.runs.length} ${doc.runs.length === 1 ? "run" : "runs"}`);
  }
  const height = 28 + lines.length * 18;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="${height}" viewBox="0 0 320 ${height}">`,
    `<rect width="320" height="${height}" fill="transparent"/>`,
  ];
  lines.forEach((line, index) => {
    const size = index === 0 ? 15 : 12;
    parts.push(
      `<text x="12" y="${22 + index * 18}" fill="currentColor" font-family="sans-serif" font-size="${size}">${escapeXml(line)}</text>`,
    );
  });
  parts.push("</svg>");
  return parts.join("");
}

export function hierarchySvg(doc: CableMapDocument): string {
  const lines: { level: number; text: string }[] = [{ level: 1, text: doc.name || "Cable plant" }];
  for (const run of doc.runs) {
    lines.push({ level: 2, text: run.source.building || run.destination.building || "Site" });
    lines.push({ level: 3, text: run.source.room || run.destination.room || "Room" });
    lines.push({ level: 4, text: run.source.rack || run.destination.rack || "Rack" });
    lines.push({ level: 5, text: run.source.panel || run.destination.panel || run.destination.outlet || "Panel" });
    lines.push({ level: 6, text: `${run.source.port || run.destination.port || "port"} — ${run.label || run.id}` });
  }
  if (doc.runs.length === 0) lines.push({ level: 2, text: "No cable runs yet" });
  const height = Math.max(160, 28 + lines.length * 22);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}">`,
    `<rect width="100%" height="100%" fill="#f3f6f4"/>`,
  ];
  lines.forEach((line, index) => {
    parts.push(`<text x="${16 + (line.level - 1) * 16}" y="${28 + index * 22}" fill="#1c2420" font-family="sans-serif" font-size="14">${escapeXml(line.text)}</text>`);
  });
  parts.push("</svg>");
  return parts.join("");
}

export function rackLayout(doc: CableMapDocument): RackPanel[] {
  const panels = new Map<string, RackPanel>();
  const add = (run: CableRun, side: "source" | "destination") => {
    const end = side === "source" ? run.source : run.destination;
    const outletOnly = !end.panel.trim() && !end.port.trim() && !!end.outlet.trim();
    if (!end.panel.trim() && !end.port.trim() && !outletOnly) return;
    const key = outletOnly
      ? ["outlet", end.building, end.room, end.outlet].join("|").toLowerCase()
      : [end.building, end.room, end.rack, end.panel].join("|").toLowerCase();
    const panel = panels.get(key) ?? {
      key,
      building: end.building,
      room: end.room,
      rack: end.rack,
      panel: outletOnly ? end.outlet : end.panel || "Panel",
      ports: [],
    };
    const port = outletOnly ? end.outlet : end.port || end.outlet;
    if (port && !panel.ports.some((item) => item.port === port && item.runId === run.id)) {
      panel.ports.push({ port, status: run.status || "planned", media: run.media, label: run.label, runId: run.id });
    }
    panels.set(key, panel);
  };
  for (const run of doc.runs) {
    add(run, "source");
    add(run, "destination");
  }
  const size = doc.panelSize > 0 ? Math.min(288, doc.panelSize) : 0;
  for (const panel of panels.values()) {
    if (size > 0 && !panel.key.startsWith("outlet|")) {
      const have = new Set(panel.ports.map((item) => item.port));
      for (let number = 1; number <= size; number += 1) {
        const port = String(number);
        if (!have.has(port)) panel.ports.push({ port, status: "open", media: "", label: "", runId: "" });
      }
    }
    panel.ports.sort((a, b) => a.port.localeCompare(b.port, undefined, { numeric: true }));
  }
  return [...panels.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function searchBlob(doc: CableMapDocument): string {
  return [
    doc.name,
    ...doc.runs.flatMap((run) => [run.label, fieldValue(run, "source.room"), fieldValue(run, "destination.outlet"), run.notes]),
    ...doc.trunks.map((trunk) => trunk.label),
    fiberSearchText(doc),
  ]
    .filter((part) => part.trim())
    .join(" ");
}
