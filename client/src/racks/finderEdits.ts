import { updateRow, nextRowId } from "../../../server/src/racks/grid.ts";
import type { RackGap, RackSpaceQuery } from "../../../server/src/racks/freeSpace.ts";
import { blankRow, type RackDevice, type RackElevationDocument } from "../../../server/src/racks/model.ts";

/** Mark ports Reserved. A description replaces what they have only when one is given. */
export function reservePorts(doc: RackElevationDocument, ids: readonly string[], description: string): RackElevationDocument {
  let next = doc;
  for (const id of ids) {
    next = updateRow(next, "ports", id, "status", "Reserved");
    if (description.trim()) next = updateRow(next, "ports", id, "description", description.trim());
  }
  return next;
}

/** Add a Planned device at the lowest unit of a gap, with the values the search used. */
export function addDeviceInGap(doc: RackElevationDocument, gap: RackGap, query: RackSpaceQuery): { document: RackElevationDocument; id: string } {
  const id = nextRowId(doc, "devices");
  const given = (value: number | undefined) => (value ? String(value) : "");
  const device = {
    ...blankRow("devices", id),
    rack: gap.rack,
    position: String(gap.position),
    heightU: String(query.height),
    face: query.face === "rear" ? "Rear" : "Front",
    fullDepth: query.fullDepth ? "Yes" : "No",
    status: "Planned",
    powerTypical: given(query.power),
    weight: given(query.weight),
    psuCount: given(query.psus),
  } as RackDevice;
  return { document: { ...doc, devices: [...doc.devices, device] }, id };
}
