/**
 * Read-only finders the automation API and MCP run against one rack elevation
 * in the library. They read files and never write one.
 */
import { readPortLinks } from "./deviceUsageStore.js";
import { findFreePorts, freePortNotes, type FreePorts } from "./racks/freePorts.js";
import { findRackSpace, type RackSpace } from "./racks/freeSpace.js";
import { sameName } from "./racks/layout.js";
import { MAX_RACK_UNITS } from "./racks/model.js";
import { readRackElevation } from "./racks/store.js";
import { httpFail } from "./storage.js";

/** Longest name an error repeats back. */
const NAME_IN_ERROR = 200;

export type FreePortInput = { device?: unknown; rack?: unknown; type?: unknown; speed?: unknown; poe?: unknown };

export type RackSpaceInput = {
  height?: unknown;
  face?: unknown;
  fullDepth?: unknown;
  power?: unknown;
  weight?: unknown;
  supplies?: unknown;
  row?: unknown;
  rack?: unknown;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

/** A name that nothing in the document has is a mistake, not an empty answer. */
function known(path: string, noun: string, value: unknown, names: readonly string[]): string {
  const name = text(value);
  if (name && !names.some((item) => sameName(item, name))) throw httpFail(404, `${path} has no ${noun} named ${name.slice(0, NAME_IN_ERROR)}.`, "not_found");
  return name;
}

function amount(value: unknown, name: string): number {
  const raw = text(value);
  if (!raw) return 0;
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(raw)) throw httpFail(400, `${name} must be a number, 0 or more.`, "invalid");
  return Number(raw);
}

export async function readFreePorts(elevationPath: string, input: FreePortInput): Promise<{ path: string } & FreePorts & { notes: string[] }> {
  const { path, document } = await readRackElevation(elevationPath);
  const device = known(path, "device", input.device, document.devices.map((item) => item.name));
  const rack = known(path, "rack", input.rack, document.racks.map((item) => item.name));
  const usage = await readPortLinks(path, document, device);
  const found = findFreePorts(document, usage, { device, rack, type: text(input.type), speed: text(input.speed), poe: text(input.poe) });
  return { path, ...found, notes: freePortNotes(found) };
}

export async function readRackSpace(elevationPath: string, input: RackSpaceInput): Promise<{ path: string } & RackSpace> {
  const height = text(input.height).replace(/\s*u$/i, "");
  if (!/^\d{1,3}$/.test(height) || Number(height) < 1 || Number(height) > MAX_RACK_UNITS) {
    throw httpFail(400, `height is required, in rack units from 1 to ${MAX_RACK_UNITS}.`, "invalid");
  }
  const face = text(input.face).toLowerCase() || "front";
  if (face !== "front" && face !== "rear") throw httpFail(400, "face must be front or rear.", "invalid");
  const supplies = amount(input.supplies, "supplies");
  if (!Number.isInteger(supplies)) throw httpFail(400, "supplies must be a whole number.", "invalid");
  const [power, weight] = [amount(input.power, "power"), amount(input.weight, "weight")];
  const { path, document } = await readRackElevation(elevationPath);
  return {
    path,
    ...findRackSpace(document, {
      height: Number(height),
      face,
      fullDepth: input.fullDepth === true || text(input.fullDepth).toLowerCase() === "true",
      power,
      weight,
      psus: supplies,
      row: known(path, "row", input.row, document.racks.map((item) => item.row.trim() || "No row")),
      rack: known(path, "rack", input.rack, document.racks.map((item) => item.name)),
    }),
  };
}
