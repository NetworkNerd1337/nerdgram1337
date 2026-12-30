/**
 * What the site page shows, worked out from the linked documents: one entry
 * per document, the circuits, subnets, and VLANs that belong to the site, and
 * the upcoming changes. The server builds the page from it and the export
 * builds `index.html` from it, so both always say the same thing. Nothing
 * here touches the disk.
 */
import type { CableMapDocument } from "../cableMap/model.js";
import type { CircuitInventoryDocument } from "../circuits/model.js";
import { extractClickLinks, normalizeWorkspacePath, resolveDiagramTarget } from "../diagramLinks.js";
import type { IpPlanDocument } from "../ipplans/model.js";
import { LINKED_DOCUMENT_KEYS, linkedDocuments } from "../linkedDocuments.js";
import type { RackElevationDocument } from "../racks/model.js";
import { isoMinutes } from "../runbooks/grid.js";
import { stepLabel, stepNumbers, type RunbookDocument } from "../runbooks/model.js";
import { stepTargetPath } from "../runbooks/targets.js";
import type { SiteCrossLink } from "./crossLinks.js";
import { detailsFromRack, linkName, SITE_LINK_INFO, type SiteDetails, type SiteDocument, type SiteLink, type SiteLinkKind } from "./model.js";
import { circuitsForSite, countMatches, planForSite, planRows, selectCircuits } from "./rows.js";

/** A linked document that was read. Diagrams are Mermaid text. */
export type SiteContent =
  | { kind: "diagrams"; source: string; title: string }
  | { kind: "cablemaps"; document: CableMapDocument }
  | { kind: "racks"; document: RackElevationDocument }
  | { kind: "circuits"; document: CircuitInventoryDocument }
  | { kind: "ipplans"; document: IpPlanDocument }
  | { kind: "runbooks"; document: RunbookDocument };

export type LoadedLink = {
  link: SiteLink;
  kind: SiteLinkKind;
  /** missing: nothing is at the path. invalid: the file is there and cannot be used. */
  status: "ok" | "missing" | "invalid";
  message?: string;
  hash?: string;
  mtimeMs?: number;
  content?: SiteContent;
};

export type SiteItemRows = {
  chosen: number;
  total: number;
  /** "circuits" or "subnets". */
  noun: string;
  vlans?: number;
  hosts?: number;
  /** Rows picked by hand that the document no longer has. */
  lost: string[];
};

export type SiteItem = {
  path: string;
  kind: SiteLinkKind;
  /** The document's own name, or its file name. */
  name: string;
  status: "ok" | "missing" | "invalid";
  message?: string;
  hash?: string;
  mtimeMs?: number;
  /** Counts, such as "2 racks · 14 devices". Blank when there is nothing to say. */
  detail: string;
  /** Set when only this site's rows are included. */
  rows?: SiteItemRows;
  /** Set for a whole document where some rows, but not all, match the site name. */
  hint?: { matched: number; total: number; noun: string };
  /** Empty site details this rack elevation could fill. */
  fill?: Partial<SiteDetails>;
};

export type SiteCircuitRow = {
  path: string;
  id: string;
  circuitId: string;
  carrier: string;
  bandwidth: string;
  status: string;
  aSite: string;
  zSite: string;
  contractEnd: string;
};
export type SiteSubnetRow = { path: string; id: string; prefix: string; name: string; vlan: string; vrf: string; gateway: string; location: string; status: string };
export type SiteVlanRow = { path: string; id: string; vlanId: string; name: string; vrf: string; purpose: string; status: string };

export type SiteChange = {
  path: string;
  name: string;
  changeNumber: string;
  state: string;
  plannedStart: string;
  plannedEnd: string;
  /** The planned window is over and no outcome is recorded. */
  past: boolean;
  /** The change has started and has not finished. */
  running: boolean;
  linked: boolean;
  /** Linked documents its steps target, by name, with the steps. */
  targets: { path: string; name: string; steps: string[] }[];
};

/** A list for the page. `total` counts every row, also the ones past the page's limit. */
export type SiteRows<T> = { rows: T[]; total: number };

export type SitePage = {
  items: SiteItem[];
  circuits: SiteRows<SiteCircuitRow>;
  subnets: SiteRows<SiteSubnetRow>;
  vlans: SiteRows<SiteVlanRow>;
  changes: SiteChange[];
};

export type SiteSuggestion = { path: string; kind: SiteLinkKind; name: string; reasons: string[] };

function count(value: number, one: string, many = `${one}s`): string {
  return `${value} ${value === 1 ? one : many}`;
}

function nameOf(entry: LoadedLink): string {
  const { content } = entry;
  if (!content) return linkName(entry.link.path);
  return (content.kind === "diagrams" ? content.title : content.document.name).trim() || linkName(entry.link.path);
}

/** The document as the package includes it: whole, or with only the site's rows. */
export function includedContent(entry: LoadedLink, linkedRacks: readonly string[]): SiteContent | undefined {
  const { content, link } = entry;
  if (!content || !link.rows) return content;
  if (content.kind === "circuits") return { kind: "circuits", document: circuitsForSite(content.document, link.rows) };
  if (content.kind === "ipplans") return { kind: "ipplans", document: planForSite(content.document, link.rows, linkedRacks) };
  return content;
}

export function linkedRackPaths(doc: Pick<SiteDocument, "links">): string[] {
  return doc.links.map((link) => link.path).filter((path) => path.toLowerCase().endsWith(SITE_LINK_INFO.racks.ext));
}

function detailOf(content: SiteContent): string {
  switch (content.kind) {
    case "diagrams":
      return "";
    case "cablemaps": {
      const { runs, trunks } = content.document;
      return [count(runs.length, "cable run"), trunks.length > 0 ? count(trunks.length, "trunk or fiber cable", "trunks and fiber cables") : ""].filter(Boolean).join(" · ");
    }
    case "racks":
      return `${count(content.document.racks.length, "rack")} · ${count(content.document.devices.length, "device")}`;
    case "circuits":
      return count(content.document.circuits.length, "circuit");
    case "ipplans": {
      const { subnets, vlans, hosts } = content.document;
      return [count(subnets.length, "subnet"), count(vlans.length, "VLAN"), hosts.length > 0 ? count(hosts.length, "host") : ""].filter(Boolean).join(" · ");
    }
    case "runbooks": {
      const { fields, steps } = content.document;
      return [fields.changeNumber.trim(), fields.state.trim(), count(steps.length, "step")].filter(Boolean).join(" · ");
    }
  }
}

function rowsOf(entry: LoadedLink): SiteItemRows | undefined {
  const { content, link } = entry;
  if (!link.rows || !content) return undefined;
  if (content.kind === "circuits") {
    const selection = selectCircuits(content.document, link.rows);
    return { chosen: selection.ids.size, total: content.document.circuits.length, noun: "circuits", lost: selection.lost.map((pick) => pick.label || pick.id) };
  }
  if (content.kind === "ipplans") {
    const selection = planRows(content.document, link.rows);
    return {
      chosen: selection.subnets.ids.size,
      total: content.document.subnets.length,
      noun: "subnets",
      vlans: selection.vlanIds.size,
      hosts: selection.hostIds.size,
      lost: selection.lost.map((pick) => pick.label || pick.id),
    };
  }
  return undefined;
}

function itemOf(doc: SiteDocument, entry: LoadedLink, included: SiteContent | undefined): SiteItem {
  const { content, link } = entry;
  const item: SiteItem = {
    path: link.path,
    kind: entry.kind,
    name: nameOf(entry),
    status: entry.status,
    detail: included ? detailOf(included) : "",
    ...(entry.message ? { message: entry.message } : {}),
    ...(entry.hash ? { hash: entry.hash } : {}),
    ...(entry.mtimeMs != null ? { mtimeMs: entry.mtimeMs } : {}),
  };
  const rows = rowsOf(entry);
  if (rows) item.rows = rows;
  const site = doc.fields.siteName.trim();
  if (!link.rows && site && (content?.kind === "circuits" || content?.kind === "ipplans")) {
    const found = countMatches(content.document, [site]);
    if (found.matched > 0 && found.matched < found.total) item.hint = { ...found, noun: content.kind === "circuits" ? "circuits" : "subnets" };
  }
  if (content?.kind === "racks") {
    const fill = detailsFromRack(doc, content.document.fields);
    if (fill) item.fill = fill;
  }
  return item;
}

function nowMinutes(now: Date): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()) / 60_000);
}

/** A change with no outcome is still to come, also when its window has passed. */
export function isUpcoming(document: RunbookDocument): boolean {
  return !document.fields.outcome.trim();
}

type TargetUse = { path: string; steps: string[] };

/** The package documents a runbook's steps target. */
function targetsIn(document: RunbookDocument, links: ReadonlyMap<string, SiteLink>): TargetUse[] {
  const numbers = stepNumbers(document.steps);
  const uses = new Map<string, TargetUse>();
  for (const step of document.steps) {
    const target = stepTargetPath(step.target);
    const link = target ? links.get(target.toLowerCase()) : undefined;
    if (!link) continue;
    const use = uses.get(link.path) ?? { path: link.path, steps: [] };
    use.steps.push(stepLabel(step, numbers));
    uses.set(link.path, use);
  }
  return [...uses.values()];
}

/** The time a list sorts by. A change with no readable start goes last. */
function startOf(change: SiteChange): number {
  return isoMinutes(change.plannedStart) ?? Number.POSITIVE_INFINITY;
}

export type LibraryRunbook = { path: string; document: RunbookDocument };

/**
 * Runbooks with no outcome that are linked, or that have a step targeting a
 * document the package links whole. A runbook that only targets a document
 * linked in part can be about another site, so it is only suggested.
 */
export function siteChanges(entries: readonly LoadedLink[], runbooks: readonly LibraryRunbook[], now = new Date()): SiteChange[] {
  const links = new Map(entries.map((entry) => [entry.link.path.toLowerCase(), entry.link]));
  const names = new Map(entries.map((entry) => [entry.link.path, nameOf(entry)]));
  const current = nowMinutes(now);
  const out: SiteChange[] = [];
  for (const { path, document } of runbooks) {
    if (!isUpcoming(document)) continue;
    const linked = links.has(path.toLowerCase());
    const targets = targetsIn(document, links);
    if (!linked && !targets.some((use) => !links.get(use.path.toLowerCase())?.rows)) continue;
    const { fields } = document;
    const running = fields.actualStart.trim() !== "" && fields.actualEnd.trim() === "";
    const end = isoMinutes(fields.plannedEnd) ?? isoMinutes(fields.plannedStart);
    out.push({
      path,
      name: document.name.trim() || linkName(path),
      changeNumber: fields.changeNumber.trim(),
      state: fields.state.trim(),
      plannedStart: fields.plannedStart.trim(),
      plannedEnd: fields.plannedEnd.trim(),
      past: !running && end !== null && end < current,
      running,
      linked,
      targets: targets.map((use) => ({ path: use.path, name: names.get(use.path) ?? linkName(use.path), steps: use.steps })),
    });
  }
  return out.sort((a, b) => {
    const left = startOf(a);
    const right = startOf(b);
    return left === right ? a.path.localeCompare(b.path) : left - right;
  });
}

function capped<T>(rows: T[], cap: number): SiteRows<T> {
  return { rows: rows.slice(0, cap), total: rows.length };
}

/** The page for a package whose documents have been read. `cap` limits each list. */
export function sitePage(
  doc: SiteDocument,
  entries: readonly LoadedLink[],
  options: { runbooks?: readonly LibraryRunbook[]; cap?: number; now?: Date } = {},
): SitePage {
  const cap = options.cap ?? Number.POSITIVE_INFINITY;
  const racks = linkedRackPaths(doc);
  const items: SiteItem[] = [];
  const circuits: SiteCircuitRow[] = [];
  const subnets: SiteSubnetRow[] = [];
  const vlans: SiteVlanRow[] = [];
  for (const entry of entries) {
    const included = includedContent(entry, racks);
    items.push(itemOf(doc, entry, included));
    const { path } = entry.link;
    if (included?.kind === "circuits") {
      for (const row of included.document.circuits) {
        circuits.push({
          path,
          id: row.id,
          circuitId: row.circuitId,
          carrier: row.carrier,
          bandwidth: row.bandwidth,
          status: row.status,
          aSite: row.aSite,
          zSite: row.zSite,
          contractEnd: row.contractEnd,
        });
      }
    }
    if (included?.kind === "ipplans") {
      for (const row of included.document.subnets) {
        subnets.push({
          path,
          id: row.id,
          prefix: row.prefix,
          name: row.name,
          vlan: row.vlan,
          vrf: row.vrf,
          gateway: row.gateway,
          location: row.location,
          status: row.status,
        });
      }
      for (const row of included.document.vlans) {
        vlans.push({ path, id: row.id, vlanId: row.vlanId, name: row.name, vrf: row.vrf, purpose: row.purpose, status: row.status });
      }
    }
  }
  const linkedRunbooks = entries.flatMap((entry) =>
    entry.content?.kind === "runbooks" ? [{ path: entry.link.path, document: entry.content.document }] : [],
  );
  return {
    items,
    circuits: capped(circuits, cap),
    subnets: capped(subnets, cap),
    vlans: capped(vlans, cap),
    changes: siteChanges(entries, options.runbooks ?? linkedRunbooks, options.now),
  };
}

/** Links that do not work and picked rows that are gone, for the page and the document checks. */
export function siteItemWarnings(items: readonly SiteItem[]): { message: string; linkPath: string }[] {
  const out: { message: string; linkPath: string }[] = [];
  for (const item of items) {
    if (item.status === "missing") out.push({ linkPath: item.path, message: `${item.path} is not in the library.` });
    else if (item.status === "invalid") out.push({ linkPath: item.path, message: `${item.path} could not be read.` });
    if (item.rows && item.rows.chosen === 0) out.push({ linkPath: item.path, message: `No ${item.rows.noun} in ${item.name} are included.` });
    if (item.rows && item.rows.lost.length > 0) {
      const names = item.rows.lost.slice(0, 5).join(", ");
      out.push({ linkPath: item.path, message: `${item.name} no longer has ${item.rows.lost.length === 1 ? "a row" : "rows"} picked for this site: ${names}${item.rows.lost.length > 5 ? ", and more" : ""}.` });
    }
  }
  return out;
}

/** Library documents a diagram links: its front matter lists and its click links to diagrams. */
export function diagramReferences(path: string, source: string): string[] {
  const out: string[] = [];
  for (const key of LINKED_DOCUMENT_KEYS) out.push(...linkedDocuments(source, key));
  for (const link of extractClickLinks(source)) {
    const target = resolveDiagramTarget(link.target, path);
    if (target.ok) out.push(target.path);
  }
  return [...new Set(out)];
}

/** Library documents a document links. */
export function contentReferences(path: string, content: SiteContent): string[] {
  switch (content.kind) {
    case "diagrams":
      return diagramReferences(path, content.source);
    case "cablemaps":
      return (content.document.rackElevations ?? []).map(normalizeWorkspacePath);
    case "ipplans":
      return content.document.rackElevations.map(normalizeWorkspacePath);
    case "runbooks":
      return [...new Set(content.document.steps.map((step) => stepTargetPath(step.target)).filter((target): target is string => target !== null))];
    default:
      return [];
  }
}

export type LibraryDocument = { path: string; kind: SiteLinkKind; name: string; references: readonly string[]; upcoming?: boolean };

/**
 * Documents connected to the package and not in it, each with the reason.
 * `library` is every document that can be linked. A document that points at
 * one linked in part is not suggested, except a runbook with no outcome:
 * a company-wide plan is linked from every site's diagrams.
 */
export function siteSuggestions(entries: readonly LoadedLink[], library: readonly LibraryDocument[], shown: ReadonlySet<string> = new Set()): SiteSuggestion[] {
  const linked = new Map(entries.map((entry) => [entry.link.path.toLowerCase(), entry]));
  const known = new Map(library.map((item) => [item.path.toLowerCase(), item]));
  const found = new Map<string, SiteSuggestion>();
  const add = (item: LibraryDocument, reason: string) => {
    const key = item.path.toLowerCase();
    if (linked.has(key) || shown.has(key)) return;
    const entry = found.get(key) ?? { path: item.path, kind: item.kind, name: item.name, reasons: [] };
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
    found.set(key, entry);
  };
  for (const entry of entries) {
    if (!entry.content) continue;
    const verb = entry.kind === "runbooks" ? "targeted by" : "linked from";
    // A shared plan can link every site's racks.
    if (entry.link.rows) continue;
    for (const path of contentReferences(entry.link.path, entry.content)) {
      const item = known.get(path.toLowerCase());
      if (item) add(item, `${verb} ${nameOf(entry)}`);
    }
  }
  for (const item of library) {
    if (linked.has(item.path.toLowerCase())) continue;
    for (const path of item.references) {
      const entry = linked.get(path.toLowerCase());
      if (!entry) continue;
      if (item.kind === "runbooks") {
        if (item.upcoming) add(item, entry.link.rows ? `has a step that targets ${nameOf(entry)}, which is included in part` : `has a step that targets ${nameOf(entry)}`);
      } else if (!entry.link.rows) {
        add(item, `links ${nameOf(entry)}`);
      }
    }
  }
  return [...found.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** Links in the included documents that lead to a library document the package does not have. */
export function linksOutside(entries: readonly LoadedLink[]): { from: string; name: string; to: string[] }[] {
  const linked = new Set(entries.filter((entry) => entry.status === "ok").map((entry) => entry.link.path.toLowerCase()));
  const racks = [...linked].filter((path) => path.endsWith(SITE_LINK_INFO.racks.ext));
  const out: { from: string; name: string; to: string[] }[] = [];
  for (const entry of entries) {
    // What a partial document leaves out is not named: the path itself can be another site's.
    const content = includedContent(entry, racks);
    if (!content) continue;
    const to = contentReferences(entry.link.path, content).filter((path) => !linked.has(path.toLowerCase()));
    if (to.length > 0) out.push({ from: entry.link.path, name: nameOf(entry), to });
  }
  return out;
}

/** The site page with the documents it suggests, as the server sends it. */
export type SiteOverview = SitePage & {
  path: string;
  suggestions: SiteSuggestion[];
  /** Documents in the package that could link each other and do not. */
  unlinked: SiteCrossLink[];
};
