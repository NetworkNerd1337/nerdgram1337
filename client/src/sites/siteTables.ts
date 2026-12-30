import type { SiteCircuitRow, SiteSubnetRow, SiteVlanRow } from "../../../server/src/sites/page.ts";

/** The rows the site page and an exported `index.html` list, with a header row. */
export function circuitTable(rows: readonly SiteCircuitRow[]): string[][] {
  return [
    ["Circuit ID", "Carrier", "Bandwidth", "Status", "A site", "Z site", "Contract end"],
    ...rows.map((row) => [row.circuitId, row.carrier, row.bandwidth, row.status, row.aSite, row.zSite, row.contractEnd]),
  ];
}

export function subnetTable(rows: readonly SiteSubnetRow[]): string[][] {
  return [
    ["Prefix", "Name", "VLAN", "VRF", "Gateway", "Location", "Status"],
    ...rows.map((row) => [row.prefix, row.name, row.vlan, row.vrf, row.gateway, row.location, row.status]),
  ];
}

export function vlanTable(rows: readonly SiteVlanRow[]): string[][] {
  return [["VLAN ID", "Name", "VRF", "Purpose", "Status"], ...rows.map((row) => [row.vlanId, row.name, row.vrf, row.purpose, row.status])];
}
