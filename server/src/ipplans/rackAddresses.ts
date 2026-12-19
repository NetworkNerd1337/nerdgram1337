/**
 * A rack elevation's device management addresses checked against the IP and
 * VLAN plans that link it. Plans find the elevation through their existing
 * `rackElevations` list. Nothing is changed in either document.
 */
import { addressSubnet, hostAddressText } from "./hosts.js";
import type { IpPlanHost, IpPlanSubnet } from "./model.js";
import type { RackDevice } from "../racks/model.js";

/** The parts of a plan the rack check reads. */
export type PlanForRack = { path: string; name: string; subnets: IpPlanSubnet[]; hosts: IpPlanHost[] };

/** A device warning from a plan that links the rack elevation. */
export type RackPlanWarning = { deviceId: string; planPath: string; planName: string; message: string };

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

