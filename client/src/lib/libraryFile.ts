import { downloadIpPlanShareHtml } from "../ipplans/shareIpPlan";
import { downloadRacksShareHtml } from "../racks/shareRacks";
import { downloadRunbookShareHtml } from "../runbooks/shareRunbooks";
import { cableRenameMessage, cableRenameTarget, isCableMapFile } from "./cableLibrary";
import { circuitRenameMessage, circuitRenameTarget, isCircuitInventoryFile } from "./circuitLibrary";
import { ipPlanRenameMessage, ipPlanRenameTarget, isIpPlanFile } from "./ipPlanLibrary";
import { displayName, ensureMmd } from "./paths";
import { isRacksFile, racksRenameMessage, racksRenameTarget } from "./rackLibrary";
import { isRunbookFile, runbookRenameMessage, runbookRenameTarget } from "./runbookLibrary";
import { downloadCableShareHtml } from "./shareCable";
import { downloadCircuitShareHtml } from "./shareCircuits";
import { downloadShareHtml } from "./shareDiagram";
import { isSiteFile, siteRenameMessage, siteRenameTarget } from "./siteLibrary";

type FileKind = {
  matches: (path: string) => boolean;
  noun: string;
  /** Why a new name is refused, or null. */
  renameMessage: (name: string) => string | null;
  /** The file name to save for a typed name. */
  renameTarget: (name: string) => string;
  share: (path: string, title: string) => Promise<void>;
};

const KINDS: readonly FileKind[] = [
  { matches: isCableMapFile, noun: "cable map", renameMessage: cableRenameMessage, renameTarget: cableRenameTarget, share: (path) => downloadCableShareHtml(path) },
  { matches: isCircuitInventoryFile, noun: "circuit inventory", renameMessage: circuitRenameMessage, renameTarget: circuitRenameTarget, share: (path) => downloadCircuitShareHtml(path) },
  { matches: isRunbookFile, noun: "change runbook", renameMessage: runbookRenameMessage, renameTarget: runbookRenameTarget, share: (path) => downloadRunbookShareHtml(path) },
  { matches: isRacksFile, noun: "rack elevation", renameMessage: racksRenameMessage, renameTarget: racksRenameTarget, share: (path) => downloadRacksShareHtml(path) },
  { matches: isIpPlanFile, noun: "IP and VLAN plan", renameMessage: ipPlanRenameMessage, renameTarget: ipPlanRenameTarget, share: (path) => downloadIpPlanShareHtml(path) },
  { matches: isSiteFile, noun: "site package", renameMessage: siteRenameMessage, renameTarget: siteRenameTarget, share: async (path) => (await import("../sites/shareSite")).downloadSiteShareHtml(path) },
];

const DIAGRAM: FileKind = {
  matches: () => true,
  noun: "diagram",
  renameMessage: () => null,
  renameTarget: ensureMmd,
  share: (path, title) => downloadShareHtml(path, title || displayName(path) || "diagram"),
};

export function libraryFileKind(path: string): FileKind {
  return KINDS.find((kind) => kind.matches(path)) ?? DIAGRAM;
}
