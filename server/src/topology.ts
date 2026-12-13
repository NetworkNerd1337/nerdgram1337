import fs from "node:fs/promises";
import path from "node:path";
import { readDataSource, readTopologyPath, replaceTopologyPath } from "./diagramData.js";
import { acceptedTopologyPath, canonicalTopologyFile, recordedSourcePaths } from "./diagramCompanions.js";
import { modelFromMacTable } from "./macTopology.js";
import { loadOuiRows } from "./oui.js";
import { parseNeighborSource } from "./neighbors/index.js";
import { modelFromRouting } from "./routingTopology.js";
import type { NormalizedNeighbor } from "./neighbors/types.js";
import { getDataRoot, resolveSafePath } from "./paths.js";
import { hashContent, httpFail, normalizeRelative } from "./storage.js";
import { atomicWriteText } from "./storage.js";

export type CapabilityClass = "router" | "firewall" | "switch" | "wlan" | "phone" | "station" | "other";

export type TopologyDevice = {
  id: string;
  name: string;
  platform: string;
  capability: string;
  capabilityClass: CapabilityClass;
  managementIp: string;
  software: string;
  source: boolean;
  /** A next hop or adjacency whose router is not in this paste. */
  unknown?: boolean;
};

export type TopologyLink = {
  id: string;
  localDevice: string;
  localPort: string;
  remoteDevice: string;
  remotePort: string;
  mtu: string;
  /** Set when the adjacency was seen from only one side. */
  note?: string;
};

export type TopologyModel = {
  devices: TopologyDevice[];
  links: TopologyLink[];
  /** neighbors, ports, or routing. Older files are neighbor views. */
  kind?: "neighbors" | "ports" | "routing";
  summary?: string;
};

export type TopologyFile = {
  version: 1;
  schemaVersion?: 1;
  sourceFile: string;
  sourceHash: string;
  view: "3d" | "2d";
  model: TopologyModel;
};

export type TopologyRead = {
  path: string;
  file: string;
  saved: TopologyFile | null;
  model: TopologyModel | null;
  view: "3d" | "2d";
  warning: string;
  fresh: boolean;
};

const CLASS_ORDER: CapabilityClass[] = ["router", "firewall", "switch", "wlan", "phone", "station", "other"];

/** Firewall words in a capability list or a platform string, such as ASA, FTD, or Firepower. */
export function isFirewallText(text: string): boolean {
  return /firewall|firepower|\bftd\b|\basa\b|\basa\d/i.test(text);
}

export function capabilityClass(capability: string, platform = ""): CapabilityClass {
  const text = `${capability} ${platform}`.toLowerCase();
  if (isFirewallText(text)) return "firewall";
  if (text.includes("router")) return "router";
  if (text.includes("switch") || text.includes("bridge")) return "switch";
  if (text.includes("wlan") || text.includes("wireless")) return "wlan";
  if (text.includes("phone")) return "phone";
  if (text.includes("station") || text.includes("host")) return "station";
  return "other";
}

export function defaultTopologyFile(diagramPath: string): string {
  return canonicalTopologyFile(diagramPath);
}

function deviceId(name: string): string {
  return name.trim().toLowerCase();
}

export function modelFromLinks(links: readonly NormalizedNeighbor[]): TopologyModel {
  const devices = new Map<string, TopologyDevice>();
  const sources = new Set<string>();
  const ensure = (name: string): TopologyDevice => {
    const id = deviceId(name);
    const current = devices.get(id);
    if (current) return current;
    const created: TopologyDevice = {
      id,
      name: name.trim(),
      platform: "",
      capability: "",
      capabilityClass: "other",
      managementIp: "",
      software: "",
      source: false,
    };
    devices.set(id, created);
    return created;
  };
  const fill = (device: TopologyDevice, platform: string, capability: string, ip: string, software: string) => {
    if (!device.platform && platform) device.platform = platform;
    if (!device.capability && capability) device.capability = capability;
    if (capability || platform) {
      const next = capabilityClass(device.capability, device.platform);
      if (device.capabilityClass === "other" || next === "firewall") device.capabilityClass = next;
    }
    if (!device.managementIp && ip) device.managementIp = ip;
    if (!device.software && software) device.software = software;
  };
  const edges: TopologyLink[] = [];
  links.forEach((link, index) => {
    sources.add(deviceId(link.localDevice));
    const local = ensure(link.localDevice);
    const remote = ensure(link.remoteDevice);
    fill(local, link.localPlatform, link.localCapability, "", "");
    fill(remote, link.remotePlatform, link.remoteCapability, link.managementIp ?? "", link.software ?? "");
    edges.push({
      id: `l${index + 1}`,
      localDevice: local.id,
      localPort: link.localPort,
      remoteDevice: remote.id,
      remotePort: link.remotePort,
      mtu: link.mtu ?? "",
    });
  });
  for (const id of sources) {
    const device = devices.get(id);
    if (device) device.source = true;
  }
  const ordered = [...devices.values()].sort((a, b) => {
    if (a.source !== b.source) return a.source ? -1 : 1;
    const rank = CLASS_ORDER.indexOf(a.capabilityClass) - CLASS_ORDER.indexOf(b.capabilityClass);
    return rank || a.name.localeCompare(b.name);
  });
  return { devices: ordered, links: edges };
}

function parseFile(value: unknown): TopologyFile | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<TopologyFile>;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if ((record.version !== 1 && record.schemaVersion !== 1) || typeof record.sourceFile !== "string" || typeof record.sourceHash !== "string") return null;
  if (record.view !== "3d" && record.view !== "2d") return null;
  if (!record.model || !Array.isArray(record.model.devices) || !Array.isArray(record.model.links)) return null;
  return record as TopologyFile;
}

async function readJson(relativePath: string): Promise<TopologyFile | null> {
  try {
    const text = await fs.readFile(resolveSafePath(relativePath), "utf8");
    return parseFile(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

async function readText(relativePath: string): Promise<string | null> {
  try {
    const stat = await fs.lstat(resolveSafePath(relativePath));
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4 * 1024 * 1024) return null;
    return await fs.readFile(resolveSafePath(relativePath), "utf8");
  } catch {
    return null;
  }
}

export async function buildTopology(diagramSource: string): Promise<{ model: TopologyModel; sourceFile: string; sourceHash: string }> {
  const config = readDataSource(diagramSource);
  if (!config || (config.format !== "cdp" && config.format !== "lldp" && config.format !== "arpmac" && config.format !== "route")) {
    throw httpFail(400, "A topology view is only for a CDP, LLDP, MAC-table, or routing diagram.", "invalid");
  }
  const text = await readText(config.file);
  if (text == null) throw httpFail(400, "The data file for this diagram is missing or unreadable.", "invalid");
  if (config.format === "arpmac") {
    return { model: modelFromMacTable(text, loadOuiRows()), sourceFile: config.file, sourceHash: hashContent(text) };
  }
  if (config.format === "route") {
    const built = modelFromRouting(text);
    if (!built.ok) throw httpFail(400, built.error, "invalid");
    return { model: built.model, sourceFile: config.file, sourceHash: hashContent(text) };
  }
  const parsed = parseNeighborSource(config.format, text);
  if (parsed.links.length === 0) {
    const message = parsed.errors[0]?.message || "The data file has no neighbors.";
    throw httpFail(400, message, "invalid");
  }
  return { model: modelFromLinks(parsed.links), sourceFile: config.file, sourceHash: hashContent(text) };
}

async function writeTopology(diagramPath: string, body: TopologyFile): Promise<void> {
  const filePath = canonicalTopologyFile(diagramPath);
  if (!filePath.toLowerCase().endsWith(".topology.json")) {
    throw httpFail(400, "The topology file must sit beside its diagram.", "invalid");
  }
  const abs = resolveSafePath(filePath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await atomicWriteText(abs, `${JSON.stringify(body, null, 2)}\n`);
}

export async function topologyFileExists(diagramSource: string, diagramPath: string): Promise<string> {
  const canonical = acceptedTopologyPath(diagramPath, diagramSource);
  if (!canonical) return "";
  try {
    const stat = await fs.lstat(resolveSafePath(canonical));
    if (stat.isFile() && !stat.isSymbolicLink()) return canonical;
  } catch {
    return "";
  }
  return "";
}

/**
 * Rebuild a saved visualization from the current data file.
 * A missing visualization is left alone. A failed rebuild keeps the old file.
 */
export async function rebuildTopologyIfPresent(diagramPath: string, diagramSource: string): Promise<{ warning: string }> {
  const file = await topologyFileExists(diagramSource, diagramPath);
  if (!file) return { warning: "" };
  const previous = await readJson(file);
  try {
    const built = await buildTopology(diagramSource);
    const view = previous?.view === "2d" ? "2d" : "3d";
    await writeTopology(diagramPath, { version: 1, schemaVersion: 1, view, ...built });
    return { warning: "" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "The topology view could not be rebuilt.";
    return { warning: message };
  }
}

export async function createTopology(diagramPath: string, diagramSource: string, view: "3d" | "2d"): Promise<{ content: string; file: string }> {
  const built = await buildTopology(diagramSource);
  const file = canonicalTopologyFile(diagramPath);
  await writeTopology(diagramPath, { version: 1, schemaVersion: 1, view, ...built });
  const content = replaceTopologyPath(diagramSource, file);
  if (readTopologyPath(content) !== file) throw httpFail(400, "The topology path could not be saved.", "invalid");
  return { content, file };
}

export async function removeTopology(diagramSource: string, diagramPath: string): Promise<string> {
  const file = await topologyFileExists(diagramSource, diagramPath);
  if (file) await fs.rm(resolveSafePath(file), { force: true });
  return replaceTopologyPath(diagramSource, null);
}

export async function readTopology(diagramPath: string, diagramSource: string, persist: boolean, force = false): Promise<TopologyRead> {
  const file = await topologyFileExists(diagramSource, diagramPath);
  if (!file) throw httpFail(404, "This diagram has no topology view.", "not_found");
  const saved = await readJson(file);
  if (!saved) throw httpFail(400, "The topology file could not be read.", "invalid");
  let model = saved.model;
  let warning = "";
  let fresh = true;
  try {
    const built = await buildTopology(diagramSource);
    fresh = !force && built.sourceHash === saved.sourceHash && built.sourceFile === saved.sourceFile;
    if (!fresh) {
      model = built.model;
      if (persist) {
        await writeTopology(diagramPath, { ...saved, sourceFile: built.sourceFile, sourceHash: built.sourceHash, model });
        fresh = true;
      } else {
        warning = "Showing the current data. The saved view was not updated because this diagram is open for editing elsewhere.";
      }
    }
  } catch (err) {
    warning = err instanceof Error ? err.message : "The topology view could not be rebuilt.";
    model = saved.model;
    fresh = false;
  }
  return { path: diagramPath, file, saved, model, view: saved.view, warning, fresh };
}

async function eachDiagram(): Promise<{ path: string; content: string }[]> {
  const root = getDataRoot();
  const found: { path: string; content: string }[] = [];
  const walk = async (dir: string, rel: string): Promise<void> => {
    let entries: { name: string; isDirectory: () => boolean; isFile: () => boolean }[] = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(child, childRel);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".mmd")) {
        try {
          const content = await fs.readFile(child, "utf8");
          found.push({ path: childRel, content });
        } catch {
          continue;
        }
      }
    }
  };
  await walk(root, "");
  return found;
}

/** After a data file is written, refresh every saved view that reads it. */
export async function rebuildTopologiesForData(dataPath: string): Promise<void> {
  const target = normalizeRelative(dataPath);
  if (!target) return;
  const diagrams = await eachDiagram();
  for (const diagram of diagrams) {
    if (!recordedSourcePaths(diagram.content).includes(target)) continue;
    await rebuildTopologyIfPresent(diagram.path, diagram.content);
  }
}

export function assertDiagramPath(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw httpFail(400, "path is required", "invalid");
  const normalized = normalizeRelative(value);
  if (!normalized.toLowerCase().endsWith(".mmd")) throw httpFail(400, "path must be a diagram.", "invalid");
  resolveSafePath(normalized);
  return normalized;
}
