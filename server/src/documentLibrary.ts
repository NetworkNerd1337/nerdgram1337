/**
 * The library's tool documents, read for the document checks. One library is
 * made for one check or one library-wide pass, and each file is read at most
 * once in it, so checking many documents against each other does not read the
 * same rack elevation or cable map again for every one.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { readCableMap } from "./cableMap/store.js";
import type { CableMapDocument } from "./cableMap/model.js";
import { circuitEnds, NO_CIRCUIT_ENDS, type CircuitEnds } from "./circuits/ends.js";
import type { CircuitInventoryDocument } from "./circuits/model.js";
import { readCircuitInventory } from "./circuits/store.js";
import type { IpPlanDocument } from "./ipplans/model.js";
import type { PlanForRack } from "./ipplans/rackAddresses.js";
import { planLinksElevation } from "./ipplans/rackLinks.js";
import { readIpPlan } from "./ipplans/store.js";
import { ensureDataRoot } from "./paths.js";
import type { RackElevationDocument } from "./racks/model.js";
import { portUsage, type PortUsage } from "./racks/portLinks.js";
import { readRackElevation } from "./racks/store.js";
import type { RunbookDocument } from "./runbooks/model.js";
import { readRunbook } from "./runbooks/store.js";
import type { SiteDocument } from "./sites/model.js";
import { readSite } from "./sites/store.js";
import { circuitDirectory, type CircuitHome } from "./strandCircuits.js";
import { TOOL_KINDS, toolKindOfPath, type ToolKind } from "./toolKinds.js";
import type { FindSource } from "./valueFind.js";

export type ToolDocuments = {
  cablemaps: CableMapDocument;
  circuits: CircuitInventoryDocument;
  runbooks: RunbookDocument;
  racks: RackElevationDocument;
  ipplans: IpPlanDocument;
  sites: SiteDocument;
};

/** One document file. `stamp` changes when the file does. */
export type DocumentFile = { path: string; kind: ToolKind; stamp: string };

const READERS: { [K in ToolKind]: (filePath: string) => Promise<{ path: string; hash: string; document: ToolDocuments[K] }> } = {
  cablemaps: readCableMap,
  circuits: readCircuitInventory,
  runbooks: readRunbook,
  racks: readRackElevation,
  ipplans: readIpPlan,
  sites: readSite,
};

/** Every tool document file in the library, sorted by path. Nothing is opened: this reads folders and file times. */
export async function listDocumentFiles(): Promise<DocumentFile[]> {
  const files: DocumentFile[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      // A folder that is gone or cannot be opened is reported by the folder tree.
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(path.join(dir, entry.name), rel);
        continue;
      }
      const kind = entry.isFile() ? toolKindOfPath(entry.name) : null;
      if (!kind) continue;
      try {
        const stat = await fs.stat(path.join(dir, entry.name));
        files.push({ path: rel, kind, stamp: `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}` });
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
        files.push({ path: rel, kind, stamp: "error" });
      }
    }
  };
  await walk(ensureDataRoot(), "");
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export type DocumentLibrary = {
  /** Read one document, once. It rejects the way the document's store does. */
  read: <K extends ToolKind>(kind: K, filePath: string) => Promise<{ path: string; hash: string; document: ToolDocuments[K] }>;
  /** What circuit ends are checked against. */
  circuitEnds: () => Promise<CircuitEnds>;
  /** Circuit IDs in the library, or null when it has no circuit inventory. */
  circuitIds: () => Promise<Map<string, CircuitHome> | null>;
  /** The IP plans that link a rack elevation, by path. */
  plansForRack: (elevationPath: string) => Promise<PlanForRack[]>;
  /** The cable runs and circuits on an elevation's ports. */
  portLinks: (elevationPath: string, document: RackElevationDocument) => Promise<PortUsage>;
};

export function documentLibrary(listed?: readonly DocumentFile[]): DocumentLibrary {
  const reads = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    const found = reads.get(key) as Promise<T> | undefined;
    if (found) return found;
    const made = make();
    reads.set(key, made);
    return made;
  };
  const files = () => (listed ? Promise.resolve(listed) : once("files", listDocumentFiles));
  const read: DocumentLibrary["read"] = (kind, filePath) => once(`${kind}\n${filePath}`, () => READERS[kind](filePath));

  /** Every document of a kind. One that cannot be read is skipped here and reported on its own. */
  const all = <K extends ToolKind>(kind: K): Promise<{ path: string; hash: string; document: ToolDocuments[K] }[]> =>
    once(`all\n${kind}`, async () => {
      const out: { path: string; hash: string; document: ToolDocuments[K] }[] = [];
      for (const file of await files()) {
        if (file.kind !== kind) continue;
        try {
          out.push(await read(kind, file.path));
        } catch {
          // Reported where the document itself is checked.
        }
      }
      return out;
    });
  const maps = async () =>
    (await all("cablemaps")).map((item) => ({ kind: "cablemap" as const, path: item.path, name: item.document.name, document: item.document }));

  return {
    read,
    circuitEnds: () =>
      once("circuitEnds", async () => {
        const racks = (await all("racks")).map((item) => ({ path: item.path, name: item.document.name, document: item.document }));
        return racks.length === 0 ? NO_CIRCUIT_ENDS : circuitEnds(racks, await maps());
      }),
    circuitIds: () =>
      once("circuitIds", async () => {
        const inventories = await all("circuits");
        if (inventories.length === 0) return null;
        return circuitDirectory(inventories.map((item) => ({ path: item.path, circuitIds: item.document.circuits.map((circuit) => circuit.circuitId) })));
      }),
    async plansForRack(elevationPath) {
      return (await all("ipplans"))
        .filter((item) => planLinksElevation(item.document, elevationPath))
        .map(({ path: planPath, document }) => ({
          path: planPath,
          name: document.name.trim() || planPath,
          subnets: document.subnets,
          hosts: document.hosts,
          vlans: document.vlans,
        }));
    },
    async portLinks(elevationPath, document) {
      const sources: FindSource[] = [];
      if (document.ports.length > 0) {
        sources.push(...(await maps()));
        for (const item of await all("circuits")) sources.push({ kind: "circuits", path: item.path, name: item.document.name, document: item.document });
      }
      return portUsage(elevationPath, document, sources, "");
    },
  };
}

/**
 * The kinds whose documents a kind is checked against. When none of them
 * changed, and the document did not, its last result still holds.
 */
export const CHECKED_AGAINST: Readonly<Record<ToolKind, readonly ToolKind[]>> = {
  cablemaps: ["racks", "circuits"],
  circuits: ["racks", "cablemaps"],
  runbooks: [],
  racks: ["ipplans", "cablemaps", "circuits"],
  ipplans: ["racks"],
  // A package also links diagrams, which are not listed here, so the library-wide pass checks every package each time.
  sites: [],
};

/** One text per kind that changes when any document of that kind does. */
export function kindStamps(files: readonly DocumentFile[]): Record<ToolKind, string> {
  const hashes = new Map(TOOL_KINDS.map((kind) => [kind, createHash("sha256")]));
  for (const file of files) hashes.get(file.kind)?.update(`${file.path}=${file.stamp}\n`, "utf8");
  return Object.fromEntries([...hashes].map(([kind, hash]) => [kind, hash.digest("hex")])) as Record<ToolKind, string>;
}
