/**
 * A rack elevation's device management addresses checked against the IP and
 * VLAN plans that link it. Plans find the elevation through their existing
 * `rackElevations` list. Nothing is changed in either document.
 */
import { addressSubnet, hostAddressText } from "./hosts.js";
import type { IpPlanHost, IpPlanSubnet, IpPlanVlan } from "./model.js";
import type { RackDevice, RackPort } from "../racks/model.js";
import { portDeviceKey, readVlan, readVlanList, type VlanRange } from "../racks/ports.js";

/** The parts of a plan the rack check reads. */
export type PlanForRack = { path: string; name: string; subnets: IpPlanSubnet[]; hosts: IpPlanHost[]; vlans?: IpPlanVlan[] };

/** A device warning from a plan that links the rack elevation. */
export type RackPlanWarning = {
  /** Blank when the warning is about a port. */
  deviceId: string;
  /** The first port the warning is about. Omitted for a device warning. */
  portId?: string;
  planPath: string;
  planName: string;
  message: string;
};

function deviceLabel(device: RackDevice, index: number): string {
  return device.name.trim() || `Device row ${index + 1}`;
}

/**
 * Warnings for each device whose management address is in no subnet of a
 * plan that links this elevation, or that a host row for another device in
 * that plan already uses. A host row with no device is not counted as
 * another device. Devices with no valid address are skipped.
 */
export function rackPlanAddressWarnings(devices: readonly RackDevice[], plans: readonly PlanForRack[]): RackPlanWarning[] {
  const out: RackPlanWarning[] = [];
  devices.forEach((device, index) => {
    const address = hostAddressText(device.mgmtAddress);
    if (!address) return;
    const label = deviceLabel(device, index);
    const self = device.name.trim().toLowerCase();
    for (const plan of plans) {
      const base = { deviceId: device.id, planPath: plan.path, planName: plan.name };
      if (!addressSubnet(plan.subnets, address)) {
        out.push({ ...base, message: `${label}: management address ${address} is in no subnet of IP plan ${plan.name}.` });
      }
      const other = plan.hosts.find((host) => {
        const owner = host.device.trim();
        return owner !== "" && owner.toLowerCase() !== self && hostAddressText(host.address) === address;
      });
      if (other) {
        out.push({ ...base, message: `${label}: management address ${address} is used by ${other.device.trim()} in IP plan ${plan.name}.` });
      }
    }
  });
  return out;
}

/** VLANs named in one warning before the rest are counted. */
const SHOWN_VLANS = 8;

function vlanText(range: VlanRange): string {
  return range.from === range.to ? String(range.from) : `${range.from}-${range.to}`;
}

/**
 * Port VLANs that are in none of the plans that link this elevation, as one
 * warning per device. VLAN 1 is on every switch, so it is not checked, and a
 * tagged range passes when the plans hold any VLAN in it.
 */
export function rackPlanVlanWarnings(ports: readonly RackPort[], plans: readonly PlanForRack[]): RackPlanWarning[] {
  const known = new Set<number>();
  for (const plan of plans) {
    for (const text of [...(plan.vlans ?? []).map((vlan) => vlan.vlanId), ...plan.subnets.map((subnet) => subnet.vlan)]) {
      const vlan = readVlan(text);
      if (vlan) known.add(vlan);
    }
  }
  const first = plans[0];
  if (!first || known.size === 0) return [];
  const numbers = [...known];
  const missing = new Map<string, { port: RackPort; vlans: Set<string> }>();
  for (const port of ports) {
    const access = readVlan(port.vlan);
    const ranges = [...(access ? [{ from: access, to: access }] : []), ...(readVlanList(port.taggedVlans) ?? [])];
    for (const range of ranges) {
      if (range.to === 1 || numbers.some((vlan) => vlan >= range.from && vlan <= range.to)) continue;
      const id = portDeviceKey(port.rack, port.device);
      const found = missing.get(id) ?? { port, vlans: new Set<string>() };
      found.vlans.add(vlanText(range));
      missing.set(id, found);
    }
  }
  return [...missing.values()].map(({ port, vlans }) => {
    const list = [...vlans].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const more = list.length - SHOWN_VLANS;
    const names = list.slice(0, SHOWN_VLANS).join(", ") + (more > 0 ? `, and ${more} more` : "");
    const where = plans.length === 1 ? `not in IP plan ${first.name}` : `in none of the ${plans.length} linked IP plans`;
    return {
      deviceId: "",
      portId: port.id,
      planPath: first.path,
      planName: first.name,
      message: `${port.device.trim() || "Ports"}: ${list.length === 1 ? "VLAN" : "VLANs"} ${names} ${list.length === 1 ? "is" : "are"} ${where}. First on ${port.name.trim() || "a port with no name"}.`,
    };
  });
}
