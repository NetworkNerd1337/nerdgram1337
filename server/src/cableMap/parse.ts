import { detectNeighborKind, parseNeighborSource } from "../neighbors/index.js";
import { parseCsv, parseTableReport, restoreFormula } from "./csv.js";
import {
  DEFAULT_LABEL_PATTERN,
  blankRun,
  fieldValue,
  runId,
  type CableEnd,
  type CableMapDocument,
  type CableRun,
  type FiberTrunk,
  SCHEDULE_COLUMNS,
  withField,
} from "./model.js";

export type ParseOutcome = {
  runs: CableRun[];
  trunks: FiberTrunk[];
  warnings: string[];
  errors: string[];
};

function outcome(partial: Partial<ParseOutcome>): ParseOutcome {
  return {
    runs: partial.runs ?? [],
    trunks: partial.trunks ?? [],
    warnings: partial.warnings ?? [],
    errors: partial.errors ?? [],
  };
}

const LABEL_TOKEN = /\{(building|floor|room|rack|ru|panel|port|outlet)\}/g;

export function applyLabelPattern(pattern: string, end: CableEnd): string {
  const used = pattern.trim() || DEFAULT_LABEL_PATTERN;
  return used.replace(LABEL_TOKEN, (_, key: keyof CableEnd) => end[key] ?? "").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export function parseLabel(label: string, pattern: string): Partial<CableEnd> | null {
  const used = pattern.trim() || DEFAULT_LABEL_PATTERN;
  const tokens: (keyof CableEnd)[] = [];
  const pieces = used.split(LABEL_TOKEN);
  let expression = "^";
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index] ?? "";
    if (index % 2 === 1) {
      tokens.push(piece as keyof CableEnd);
      const next = pieces[index + 1] ?? "";
      expression += next ? `(.+?)(?=${escapeRegExp(next)})` : "(.+)";
    } else if (piece) expression += escapeRegExp(piece);
  }
  expression += "$";
  if (tokens.length === 0) return null;
  const match = new RegExp(expression).exec(label.trim());
  if (!match) return null;
  const end: Partial<CableEnd> = {};
  tokens.forEach((token, index) => {
    end[token] = match[index + 1] ?? "";
  });
  return end;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseCableLabels(text: string, pattern = DEFAULT_LABEL_PATTERN): ParseOutcome {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) {
    return outcome({ errors: ["Paste at least one cable label."] });
  }
  const warnings: string[] = [];
  const runs: CableRun[] = [];
  for (const line of lines) {
    const run = blankRun(runId(runs.length));
    run.label = line.slice(0, 200);
    const parsed = parseLabel(line, pattern);
    if (!parsed) warnings.push(`“${line.slice(0, 80)}” does not match the label pattern. It is kept as a label only.`);
    else {
      run.source = { ...run.source, ...parsed, outlet: parsed.outlet ?? "" };
    }
    runs.push(run);
  }
  return outcome({ runs, warnings });
}

export function parseInterfaceDescriptions(text: string): Map<string, string> {
  const found = new Map<string, string>();
  const lines = text.split(/\r?\n/);
  let inInterface = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("!") || line.startsWith("#")) {
      inInterface = "";
      continue;
    }
    const block = /^interface\s+(\S+)/i.exec(line);
    if (block?.[1]) {
      inInterface = block[1];
      continue;
    }
    const described = /^description\s+(.+)$/i.exec(line);
    if (described?.[1] && inInterface) {
      found.set(normalizePort(inInterface), described[1].trim());
      continue;
    }
    const pair = /^([A-Za-z]+[\w./:-]*)\s*:\s+(.+)$/.exec(line);
    if (pair?.[1] && pair[2] && !/^interface$/i.test(pair[1])) {
      found.set(normalizePort(pair[1]), pair[2].trim());
      continue;
    }
    const table = line.split(/\s{2,}|\t+/).map((part) => part.trim()).filter(Boolean);
    if (table.length >= 2 && !/^interface$/i.test(table[0] ?? "") && !/^status$/i.test(table[1] ?? "")) {
      const description = table.length >= 4 ? table.slice(3).join(" ") : table[table.length - 1] ?? "";
      const port = table[0] ?? "";
      if (port && description && !/^description$/i.test(description)) found.set(normalizePort(port), description);
    }
  }
  return found;
}

function normalizePort(value: string): string {
  return value.trim().toLowerCase();
}

export function parseNeighborDraft(neighborText: string, descriptionText: string, localDevice = ""): ParseOutcome {
  const neighbor = neighborText.trim();
  if (!neighbor) return outcome({ errors: ["Paste CDP or LLDP neighbor output."] });
  const kind = detectNeighborKind(neighbor);
  if (!kind) return outcome({ errors: ["That paste is not CDP or LLDP detail. Use show cdp neighbors detail or show lldp neighbors detail."] });
  const parsed = parseNeighborSource(kind, neighbor, localDevice.trim() ? { localDevice: localDevice.trim() } : {});
  const descriptions = parseInterfaceDescriptions(descriptionText);
  const warnings = parsed.warnings.map((item) => item.message);
  const errors = parsed.errors.map((item) => item.message);
  if (parsed.links.length === 0) {
    return outcome({
      errors: errors.length > 0 ? errors : ["No neighbor links were found in that paste."],
      warnings,
    });
  }
  const runs = parsed.links.map((link, index) => {
    const run = blankRun(runId(index));
    run.source.panel = link.localDevice;
    run.source.port = link.localPort;
    run.destination.panel = link.remoteDevice;
    run.destination.port = link.remotePort;
    run.media = "Cat6A";
    run.connector = "RJ45";
    run.status = "installed";
    const note = descriptions.get(normalizePort(link.localPort));
    if (note) {
      run.notes = note;
      const patch = /\b([A-Za-z0-9-]+)\s+to\s+([A-Za-z0-9-]+)\b/i.exec(note);
      if (patch?.[1] && patch[2]) {
        run.notes = `${note} (patch hint)`;
        warnings.push(`${link.localDevice} ${link.localPort}: description “${note}” is a draft patch hint.`);
      }
    }
    run.label = `${link.localDevice} ${link.localPort}`.slice(0, 200);
    return run;
  });
  return outcome({ runs, warnings, errors });
}

type Termination = { panel: string; port: string; room: string; side: string };

function readTermination(value: unknown): Termination {
  if (typeof value === "string") {
    const parts = value.split(":");
    if (parts.length >= 2) return { panel: parts[0]?.trim() ?? "", port: parts.slice(1).join(":").trim(), room: "", side: "" };
    return { panel: value.trim(), port: "", room: "", side: "" };
  }
  if (!value || typeof value !== "object") return { panel: "", port: "", room: "", side: "" };
  const record = value as Record<string, unknown>;
  const object = record.object && typeof record.object === "object" ? (record.object as Record<string, unknown>) : record;
  const device = object.device && typeof object.device === "object" ? (object.device as Record<string, unknown>) : null;
  const panel = textOf(device?.name) || textOf(device?.display) || textOf(object.device) || textOf(object.name);
  const port = textOf(object.name) && device ? textOf(object.name) : textOf(object.port) || textOf(record.name);
  const room = textOf(object.location) || textOf(device && (device as { location?: unknown }).location);
  const side = portSide(record.object_type);
  if (device) return { panel: textOf(device.name) || textOf(device.display), port: textOf(object.name), room, side };
  return { panel, port, room, side };
}

function portSide(value: unknown): string {
  const kind = textOf(value).toLowerCase();
  if (kind.includes("front")) return "front";
  if (kind.includes("rear")) return "rear";
  if (kind.includes("interface")) return "interface";
  return "";
}

function traceLength(record: Record<string, unknown>): string {
  const length = textOf(record.length);
  if (!length) return "";
  const unit = record.length_unit;
  const name = unit && typeof unit === "object" ? textOf((unit as { value?: unknown }).value) || textOf(unit) : textOf(unit);
  return name ? `${length} ${name}` : length;
}

function traceColor(record: Record<string, unknown>): string {
  const color = textOf(record.color);
  if (!color) return "";
  return /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(color) ? `#${color}` : color;
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return textOf(record.label) || textOf(record.value) || textOf(record.name) || textOf(record.display);
  }
  return "";
}

function mediaOf(value: string): string {
  const lower = value.toLowerCase();
  if (lower.includes("cat5")) return "Cat5e";
  if (lower.includes("cat6a")) return "Cat6A";
  if (lower.includes("cat6")) return "Cat6";
  if (lower.includes("om3")) return "OM3";
  if (lower.includes("om4")) return "OM4";
  if (lower.includes("os2") || lower.includes("smf") || lower.includes("single")) return "OS2";
  if (lower.includes("coax")) return "coax";
  return value.slice(0, 40);
}

function statusOf(value: string): string {
  const lower = value.toLowerCase();
  if (lower.includes("planned") || lower.includes("planned")) return "planned";
  if (lower.includes("decommission") || lower.includes("abandoned")) return "abandoned";
  if (lower.includes("test")) return "tested";
  if (lower.includes("connect") || lower.includes("install")) return "installed";
  return "";
}

function cableFromTerminations(index: number, label: string, type: string, status: string, color: string, length: string, a: Termination, b: Termination, notes: string): CableRun {
  const run = blankRun(runId(index));
  run.label = label || `NB-${index + 1}`;
  run.source.panel = a.panel;
  run.source.port = a.port;
  run.source.room = a.room;
  run.source.side = a.side;
  run.destination.panel = b.panel;
  run.destination.port = b.port;
  run.destination.room = b.room;
  run.destination.side = b.side;
  run.media = mediaOf(type);
  run.connector = /om|os2|\bos\b|smf|fiber|lc|sc|mpo/i.test(type) ? "LC" : "RJ45";
  run.status = statusOf(status);
  run.color = color;
  run.length = length;
  run.notes = notes;
  return run;
}

export function parseNetbox(text: string): ParseOutcome {
  const trimmed = text.trim();
  if (!trimmed) return outcome({ errors: ["Paste a NetBox cable export."] });
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const trace = netboxTrace(parsed);
      if (trace) return trace;
    } catch {
      return outcome({ errors: ["That NetBox export is not valid JSON."] });
    }
    return parseNetboxJson(trimmed);
  }
  return parseNetboxCsv(trimmed);
}

function isCableHop(item: unknown): boolean {
  if (!item || typeof item !== "object") return false;
  const record = item as Record<string, unknown>;
  return /cable/i.test(textOf(record.object_type)) || /\/cables\//i.test(textOf(record.url));
}

function isTraceHopObject(item: unknown): boolean {
  if (!item || typeof item !== "object" || Array.isArray(item)) return false;
  const record = item as Record<string, unknown>;
  if (record.origin || record.destination || record.near || record.far) return true;
  return Boolean(record.cable && typeof record.cable === "object" && !("a_terminations" in record) && !("termination_a" in record));
}

function netboxTrace(parsed: unknown): ParseOutcome | null {
  let hops: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    if (parsed.every((item) => Array.isArray(item))) hops = parsed;
    else if (parsed.some((item) => isTraceHopObject(item))) hops = parsed;
    else {
      const cableExport = parsed.some(
        (item) => item && typeof item === "object" && !Array.isArray(item) && ("a_terminations" in item || "termination_a" in item),
      );
      const endpoints = parsed.some((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return false;
        const record = item as Record<string, unknown>;
        return !("a_terminations" in record) && !("termination_a" in record) && Boolean(record.device || record.name || record.display);
      });
      if (cableExport && !endpoints) return null;
      hops = [parsed];
    }
  } else if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    hops = Array.isArray(record.trace) ? record.trace : Array.isArray(record.path) ? record.path : null;
  }
  if (!hops) return null;
  const warnings: string[] = [];
  const runs: CableRun[] = [];
  const addPair = (near: unknown, far: unknown, cable: unknown) => {
    const a = readTermination(near);
    const b = readTermination(far);
    if (!a.panel && !a.port && !b.panel && !b.port) {
      warnings.push("Skipped a trace hop with no ends.");
      return;
    }
    const cableRecord = cable && typeof cable === "object" && !Array.isArray(cable)
      ? ((cable as { object?: unknown }).object && typeof (cable as { object?: unknown }).object === "object"
        ? (cable as { object: Record<string, unknown> }).object
        : (cable as Record<string, unknown>))
      : {};
    const label = textOf(cableRecord.label) || textOf(cableRecord.id);
    const type = textOf(cableRecord.type);
    const length = traceLength(cableRecord);
    const color = traceColor(cableRecord);
    runs.push(cableFromTerminations(runs.length, label, type, "", color, length, a, b, "NetBox cable trace"));
  };
  for (const hop of hops) {
    if (Array.isArray(hop) && Array.isArray(hop[0]) && hop.length >= 3 && (hop[2] == null || Array.isArray(hop[2]))) {
      const nears = (hop[0] as unknown[]).filter((item) => item != null);
      const fars = Array.isArray(hop[2]) ? hop[2].filter((item) => item != null) : [];
      const count = Math.max(nears.length, fars.length);
      if (count === 0) {
        warnings.push("Skipped a trace hop with no ends.");
        continue;
      }
      if (nears.length > 1 || fars.length > 1) warnings.push("A trace hop had more than one end. Each pair is its own row.");
      for (let index = 0; index < count; index += 1) addPair(nears[index] ?? nears[0], fars[index] ?? fars[0], hop[1]);
      continue;
    }
    const hopRecord = !Array.isArray(hop) && hop && typeof hop === "object" ? (hop as Record<string, unknown>) : null;
    const segment = Array.isArray(hop) ? hop : hopRecord && isTraceHopObject(hopRecord) ? [] : [hop];
    const origin = hopRecord?.origin ?? hopRecord?.near;
    const destination = hopRecord?.destination ?? hopRecord?.far;
    const nestedCable = hopRecord?.cable;
    const ends = origin || destination
      ? [origin, destination]
      : segment.filter((item) => item && typeof item === "object" && !Array.isArray(item) && !isCableHop(item));
    const cable = nestedCable ?? segment.find((item) => isCableHop(item));
    addPair(ends[0], ends[1] ?? ends[0], cable);
  }
  if (runs.length === 0) return outcome({ errors: ["That NetBox cable trace has no hops."], warnings });
  return outcome({ runs, warnings });
}

function parseNetboxJson(text: string): ParseOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return outcome({ errors: ["That NetBox export is not valid JSON."] });
  }
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { results?: unknown }).results)
      ? (parsed as { results: unknown[] }).results
      : null;
  if (!rows) return outcome({ errors: ["A NetBox cable export should be a list of cables, or a results list."] });
  if (rows.length === 0) return outcome({ errors: ["That NetBox export has no cables."] });
  const warnings: string[] = [];
  const runs: CableRun[] = [];
  for (const item of rows) {
    if (!item || typeof item !== "object") {
      warnings.push("Skipped a row that is not a cable.");
      continue;
    }
    const row = item as Record<string, unknown>;
    const aList = Array.isArray(row.a_terminations) ? row.a_terminations : [row.termination_a];
    const bList = Array.isArray(row.b_terminations) ? row.b_terminations : [row.termination_b];
    const a = readTermination(aList[0]);
    const b = readTermination(bList[0]);
    if (!a.panel && !a.port && !b.panel && !b.port) {
      warnings.push(`Skipped cable ${textOf(row.label) || textOf(row.id) || runs.length + 1} because both ends are empty.`);
      continue;
    }
    const unitRecord = row.length_unit;
    const lengthUnit =
      unitRecord && typeof unitRecord === "object" && "value" in unitRecord
        ? textOf((unitRecord as { value: unknown }).value)
        : textOf(unitRecord);
    const length = [textOf(row.length), lengthUnit].filter(Boolean).join(" ");
    runs.push(cableFromTerminations(runs.length, textOf(row.label) || textOf(row.id), textOf(row.type), textOf(row.status), traceColor(row), length, a, b, ""));
  }
  if (runs.length === 0) return outcome({ errors: ["No cables could be read from that NetBox export."], warnings });
  return outcome({ runs, warnings });
}

function headerIndex(headers: string[], names: string[]): number {
  const wanted = new Set(names);
  return headers.findIndex((header) => wanted.has(header.trim().toLowerCase().replace(/\s+/g, "_")));
}

function parseNetboxCsv(text: string): ParseOutcome {
  const rows = parseCsv(text);
  if (rows.length < 2) return outcome({ errors: ["A NetBox CSV needs a header and at least one cable."] });
  const headers = rows[0]?.map((cell) => cell.trim().toLowerCase().replace(/\s+/g, "_")) ?? [];
  const labelAt = headerIndex(headers, ["label", "cable", "name"]);
  const aAt = headerIndex(headers, ["termination_a", "side_a", "a_terminations", "a"]);
  const bAt = headerIndex(headers, ["termination_b", "side_b", "b_terminations", "b"]);
  if (aAt < 0 || bAt < 0) {
    return outcome({ errors: ["That CSV is missing termination_a and termination_b columns."] });
  }
  const typeAt = headerIndex(headers, ["type", "cable_type"]);
  const statusAt = headerIndex(headers, ["status"]);
  const colorAt = headerIndex(headers, ["color"]);
  const lengthAt = headerIndex(headers, ["length"]);
  const unitAt = headerIndex(headers, ["length_unit"]);
  const warnings: string[] = [];
  const runs: CableRun[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    const a = readTermination(row[aAt] ?? "");
    const b = readTermination(row[bAt] ?? "");
    if (!a.panel && !a.port && !b.panel && !b.port) {
      warnings.push(`Row ${index + 1} has no ends and was skipped.`);
      continue;
    }
    const length = [row[lengthAt] ?? "", row[unitAt] ?? ""].map((part) => part.trim()).filter(Boolean).join(" ");
    runs.push(
      cableFromTerminations(
        runs.length,
        (row[labelAt] ?? "").trim(),
        typeAt >= 0 ? (row[typeAt] ?? "") : "",
        statusAt >= 0 ? (row[statusAt] ?? "") : "",
        colorAt >= 0 ? (row[colorAt] ?? "") : "",
        length,
        a,
        b,
        "",
      ),
    );
  }
  if (runs.length === 0) return outcome({ errors: ["No cables could be read from that NetBox CSV."], warnings });
  return outcome({ runs, warnings });
}

const HEADER_ALIASES: Record<string, string[]> = {
  label: ["cable id", "cable", "label", "cable label", "id"],
  "source.building": ["source building", "a building", "from building", "building"],
  "source.floor": ["source floor", "a floor", "from floor", "floor"],
  "source.room": ["source room", "a room", "from room", "room", "source tr"],
  "source.rack": ["source rack", "a rack", "from rack", "rack"],
  "source.ru": ["source ru", "a ru", "from ru", "ru"],
  "source.panel": ["source panel", "source device", "a panel", "from panel", "panel", "source"],
  "source.port": ["source port", "a port", "from port", "port"],
  "source.side": ["source side", "a side", "source face"],
  "destination.building": ["destination building", "b building", "to building", "dest building"],
  "destination.floor": ["destination floor", "b floor", "to floor", "dest floor"],
  "destination.room": ["destination room", "b room", "to room", "dest room"],
  "destination.rack": ["destination rack", "b rack", "to rack", "dest rack"],
  "destination.ru": ["destination ru", "b ru", "to ru", "dest ru"],
  "destination.panel": ["destination panel", "destination device", "b panel", "to panel", "dest panel", "destination"],
  "destination.port": ["destination port", "b port", "to port", "dest port"],
  "destination.side": ["destination side", "b side", "destination face"],
  "destination.outlet": ["outlet", "jack", "faceplate", "destination outlet"],
  media: ["media", "cable type", "type"],
  connector: ["connector"],
  pairs: ["pairs", "strands", "pair count", "strand count"],
  length: ["length"],
  jacket: ["jacket", "rating", "jacket rating"],
  color: ["color", "colour"],
  pathway: ["pathway", "path"],
  status: ["status"],
  testResult: ["test result", "test"],
  testDate: ["test date", "tested"],
  notes: ["notes", "note", "comments"],
  trunkId: ["trunk", "trunk id"],
  strand: ["strand"],
  circuit: ["circuit", "circuit id", "circuit number"],
};

export function suggestColumnMap(headers: readonly string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  headers.forEach((header, index) => {
    const key = header.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    const match = Object.entries(HEADER_ALIASES).find(([id, aliases]) => !used.has(id) && aliases.includes(key));
    if (!match) return;
    used.add(match[0]);
    map[String(index)] = match[0];
  });
  return map;
}

const TRUNK_MARK = "# trunks";
const TRUNK_HEADER = "Label";

export function parseScheduleCsv(text: string, columnMap?: Record<string, string>): ParseOutcome {
  const trimmed = text.trim();
  if (!trimmed) return outcome({ errors: ["Paste a cable schedule, or upload a CSV."] });
  const tableReport = parseTableReport(trimmed);
  if (tableReport.unterminated) {
    return outcome({ errors: ["A quote was started and not closed. Close the quote and try again."] });
  }
  const table = tableReport.rows;
  const trunkAt = table.findIndex((row) => (row[0] ?? "").trim() === TRUNK_MARK && (row[1] ?? "").trim() === TRUNK_HEADER);
  const rows = trunkAt >= 0 ? table.slice(0, trunkAt) : table;
  if (rows.length === 0) return outcome({ errors: ["That schedule is empty."] });
  const headers = rows[0] ?? [];
  const map = columnMap && Object.keys(columnMap).length > 0 ? columnMap : suggestColumnMap(headers);
  const fields = new Set(SCHEDULE_COLUMNS.map((column) => column.id));
  const chosen = Object.values(map).filter((id) => fields.has(id));
  if (chosen.length === 0) {
    return outcome({ errors: ["Choose which columns are the cable ID, the ends, and the other fields."] });
  }
  if (rows.length < 2) return outcome({ errors: ["That schedule has a header and no cable rows."] });
  const warnings: string[] = [];
  const runs: CableRun[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((cell) => !cell.trim())) continue;
    let run = blankRun(runId(runs.length));
    for (const [position, field] of Object.entries(map)) {
      if (!fields.has(field)) continue;
      const value = restoreFormula(row[Number(position)] ?? "");
      run = withField(run, field, value);
    }
    if (!run.label.trim() && !fieldValue(run, "source.panel").trim() && !fieldValue(run, "destination.panel").trim() && !fieldValue(run, "destination.outlet").trim()) {
      warnings.push(`Row ${index + 1} has no label and no ends. It was skipped.`);
      continue;
    }
    runs.push(run);
  }
  if (runs.length === 0) return outcome({ errors: ["No cable rows could be read from that schedule."], warnings });
  const trunks = trunkAt >= 0 ? readTrunkRows(table.slice(trunkAt + 1)) : [];
  return outcome({ runs, warnings, trunks });
}

function readTrunkRows(rows: string[][]): FiberTrunk[] {
  const trunks: FiberTrunk[] = [];
  for (const row of rows) {
    const id = row[0] ?? "";
    if (!id.trim()) continue;
    const strands = Number(row[4]);
    trunks.push({
      id: id.trim(),
      label: (row[1] ?? "").trim() || id.trim(),
      media: row[2] ?? "",
      connector: row[3] ?? "",
      strands: Number.isFinite(strands) ? Math.max(1, Math.min(288, Math.floor(strands))) : 1,
      sourcePanel: row[5] ?? "",
      destinationPanel: row[6] ?? "",
    });
  }
  return trunks;
}

export function documentCsvRows(doc: CableMapDocument): string[][] {
  const rows = scheduleRows(doc);
  if (doc.trunks.length === 0) return rows;
  rows.push(["# trunks", "Label", "Media", "Connector", "Strands", "Source panel", "Destination panel"]);
  for (const trunk of doc.trunks) {
    rows.push([trunk.id, trunk.label, trunk.media, trunk.connector, String(trunk.strands), trunk.sourcePanel, trunk.destinationPanel]);
  }
  return rows;
}

export function scheduleRows(doc: CableMapDocument): string[][] {
  const columns = SCHEDULE_COLUMNS;
  const header = columns.map((column) => column.label);
  const body = doc.runs.map((run) => columns.map((column) => fieldValue(run, column.id)));
  return [header, ...body];
}

export function labelRows(doc: CableMapDocument): string[][] {
  const header = ["Label", "Source", "Destination", "Media", "Length"];
  const body = doc.runs.map((run) => [
    run.label,
    [run.source.building, run.source.room, run.source.rack, run.source.panel, run.source.port].filter(Boolean).join(" "),
    [run.destination.building, run.destination.room, run.destination.rack, run.destination.panel, run.destination.port, run.destination.outlet].filter(Boolean).join(" "),
    run.media,
    run.length,
  ]);
  return [header, ...body];
}
