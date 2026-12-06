/**
 * Port inventory for a diagram already generated from a MAC address table.
 * It reads the stored paste. It does not change From data.
 */

import type { TopologyDevice, TopologyLink, TopologyModel } from "./topology.js";
import { TRUNK_MAC_MIN } from "./routing/ipRoute.js";
import { indexOui, lookupOui, type OuiHit, type OuiRow } from "./oui.js";

const PROMPT = /^([A-Za-z0-9][A-Za-z0-9._-]{0,63})[>#]/;
const MAC = /([0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})/i;

type Learned = { mac: string; vlan: string; port: string };

export function modelFromMacTable(text: string, rows: readonly OuiRow[]): TopologyModel {
  const switches = new Map<string, Learned[]>();
  let current = "Switch";
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const prompt = line.match(PROMPT);
    if (prompt?.[1] && /show\b/i.test(line)) {
      current = prompt[1];
      if (!switches.has(current)) switches.set(current, []);
      continue;
    }
    const mac = line.match(MAC);
    if (!mac?.[1]) continue;
    const vlan = line.match(/^(\d+)\b/)?.[1] ?? "";
    const port = line.trim().split(/\s+/).at(-1) ?? "";
    if (!vlan || !port || /^[0-9a-f.]+$/i.test(port)) continue;
    const list = switches.get(current) ?? [];
    list.push({ mac: mac[1].toLowerCase(), vlan, port });
    switches.set(current, list);
  }
  const indexed = indexOui(rows);
  const devices: TopologyDevice[] = [];
  const links: TopologyLink[] = [];
  let linkId = 1;
  const add = (device: TopologyDevice) => {
    devices.push(device);
    return device.id;
  };
  for (const [name, learned] of switches) {
    const switchId = name.trim().toLowerCase();
    add({
      id: switchId,
      name,
      platform: "",
      capability: "Switch",
      capabilityClass: "switch",
      managementIp: "",
      software: "",
      source: true,
    });
    const byPort = new Map<string, Learned[]>();
    for (const entry of learned) {
      const list = byPort.get(entry.port) ?? [];
      list.push(entry);
      byPort.set(entry.port, list);
    }
    for (const [port, entries] of byPort) {
      if (entries.length >= TRUNK_MAC_MIN) {
        const uplinkId = `${switchId}:uplink:${port.toLowerCase()}`;
        add({
          id: uplinkId,
          name: `uplink (${entries.length} MACs)`,
          platform: port,
          capability: "Uplink",
          capabilityClass: "other",
          managementIp: "",
          software: "",
          source: false,
        });
        links.push({ id: `l${linkId++}`, localDevice: switchId, localPort: port, remoteDevice: uplinkId, remotePort: "", mtu: "" });
        continue;
      }
      const portId = `${switchId}:port:${port.toLowerCase()}`;
      add({
        id: portId,
        name: port,
        platform: "",
        capability: "Port",
        capabilityClass: "other",
        managementIp: "",
        software: "",
        source: false,
      });
      links.push({ id: `l${linkId++}`, localDevice: switchId, localPort: port, remoteDevice: portId, remotePort: "", mtu: "" });
      for (const entry of entries) {
        const hit = lookupOui(entry.mac, indexed);
        const role = roleFor(hit);
        const macId = `${switchId}:mac:${entry.mac}`;
        add({
          id: macId,
          name: hit.vendor === "Unknown vendor" ? entry.mac : `${entry.mac} ${hit.vendor}`,
          platform: hit.vendor,
          capability: `MAC ${entry.mac}${entry.vlan ? ` VLAN ${entry.vlan}` : ""}${hit.hint ? ` Guess: ${hit.hint}` : ""}`,
          capabilityClass: role,
          managementIp: "",
          software: port,
          source: false,
          unknown: hit.kind === "unknown" ? true : undefined,
        });
        links.push({ id: `l${linkId++}`, localDevice: portId, localPort: port, remoteDevice: macId, remotePort: entry.vlan, mtu: "" });
      }
    }
  }
  return {
    devices,
    links,
    kind: "ports",
    summary: devices.some((device) => device.name.startsWith("uplink (")) ? "Busy ports are collapsed to one uplink node." : "",
  };
}

function roleFor(hit: OuiHit): TopologyDevice["capabilityClass"] {
  if (hit.hint === "phone") return "phone";
  if (hit.hint === "camera" || hit.hint === "printer" || hit.hint === "hypervisor") return "station";
  if (hit.kind === "virtual" && hit.hint === "hypervisor") return "station";
  if (hit.kind === "vendor" || hit.kind === "virtual") return "station";
  return "other";
}
