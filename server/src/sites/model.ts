/**
 * Site packages: a saved list of links to the library documents that describe
 * one site. A package holds references and a few site details, never copies.
 * This file touches no disk, so the browser uses it too.
 */
import { readWarningsMuted } from "../documentMute.js";
import type { ToolKind } from "../toolKinds.js";

export const SITE_EXT = ".site.json";
export const SITE_KIND = "nerdgram.site";
export const DEFAULT_SITE_NAME = "Site package";
/** Most documents one package links. */
export const MAX_SITE_LINKS = 500;
/** Most site names, picked rows, or left-out rows on one link. */
export const MAX_ROW_PICKS = 5000;
const MAX_SITE_NAMES = 50;
const FIELD_TEXT_CAP = 8000;

/** Every site detail, in form order. Each one is optional plain text. */
export const SITE_DETAIL_FIELDS = ["siteName", "siteCode", "address", "contact", "contactDetails", "notes"] as const;
export type SiteDetailField = (typeof SITE_DETAIL_FIELDS)[number];
export type SiteDetails = Record<SiteDetailField, string>;

export const SITE_DETAIL_SPECS: { id: SiteDetailField; label: string; multiline?: boolean; placeholder?: string }[] = [
  { id: "siteName", label: "Site name", placeholder: "Dallas DC" },
  { id: "siteCode", label: "Site code", placeholder: "DAL1" },
  { id: "address", label: "Address", multiline: true },
  { id: "contact", label: "Site contact" },
  { id: "contactDetails", label: "Contact phone or email" },
  { id: "notes", label: "Notes", multiline: true },
];

/** The documents a package can link, in the order the site page lists them. */
export const SITE_LINK_KINDS = ["diagrams", "cablemaps", "racks", "circuits", "ipplans", "runbooks"] as const;
export type SiteLinkKind = (typeof SITE_LINK_KINDS)[number];

export const SITE_LINK_INFO: Readonly<Record<SiteLinkKind, { ext: string; one: string; title: string }>> = {
  diagrams: { ext: ".mmd", one: "diagram", title: "Diagrams" },
  cablemaps: { ext: ".cablemap.json", one: "cable map", title: "Cable maps" },
  racks: { ext: ".racks.json", one: "rack elevation", title: "Rack elevations" },
  circuits: { ext: ".circuits.json", one: "circuit inventory", title: "Circuit inventories" },
  ipplans: { ext: ".ipplan.json", one: "IP and VLAN plan", title: "IP and VLAN plans" },
  runbooks: { ext: ".runbook.json", one: "change runbook", title: "Change runbooks" },
};

/**
 * A row chosen by hand. The label is the circuit ID, prefix, or VLAN the row
 * had when it was picked. Row ids are reused when a table is imported again,
 * so a row counts as the picked one only while its label still matches.
 */
export type RowPick = { id: string; label: string };

/** Which rows of a shared circuit inventory or IP and VLAN plan belong to the site. */
export type RowChoice = {
  /** Site names to match, case and outer spaces ignored. */
  match: string[];
  /** Circuits or subnets added by hand. */
  add: RowPick[];
  /** Circuits or subnets that match and are left out. */
  omit: RowPick[];
  /** VLANs added by hand. Plans only. */
  vlans: RowPick[];
};

export type SiteLink = {
  /** Library path of the document. */
  path: string;
  /** Only these rows are included. Absent for the whole document. */
  rows?: RowChoice;
};

export type SiteDocument = {
  kind: typeof SITE_KIND;
  version: 1;
  schemaVersion?: 1;
  name: string;
  fields: SiteDetails;
  /** In package order. The site page groups them by type and keeps this order in each. */
  links: SiteLink[];
  /** Omitted when the file has no tags. */
  tags?: string[];
  /** Check warnings are hidden for this document. Omitted when they are not. */
  warningsMuted?: true;
};

export function isSitePath(value: string): boolean {
  return value.trim().toLowerCase().endsWith(SITE_EXT);
}

export function siteLinkKind(path: string): SiteLinkKind | null {
  const lower = path.trim().toLowerCase();
  for (const kind of SITE_LINK_KINDS) {
    const ext = SITE_LINK_INFO[kind].ext;
    if (lower.endsWith(ext)) return kind;
  }
  return null;
}

export function toolKindOfLink(kind: SiteLinkKind): ToolKind | null {
  return kind === "diagrams" ? null : kind;
}

/** Only circuit inventories and IP and VLAN plans can be included in part. */
export function canChooseRows(path: string): boolean {
  const kind = siteLinkKind(path);
  return kind === "circuits" || kind === "ipplans";
}

const INVALID_SEGMENT = /[<>:"|?*\u0000-\u001f]/;

/**
 * The library path a link names, or null when it could not be a document in
 * the library: an absolute path, a drive letter, `..`, a hidden folder such as
 * `.meta`, or a file that is not a diagram or a tool document.
 */
export function siteLinkPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim().replace(/\\/g, "/");
  if (!path || path.length > 1000 || path.startsWith("/") || !siteLinkKind(path)) return null;
  const parts = path.split("/");
  if (parts.some((part) => !part.trim() || part.startsWith(".") || INVALID_SEGMENT.test(part))) return null;
  const last = parts[parts.length - 1]!;
  if (last.length <= SITE_LINK_INFO[siteLinkKind(path)!].ext.length) return null;
  return path;
}

export function sameSitePath(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function blankSiteDetails(): SiteDetails {
  const fields = {} as SiteDetails;
  for (const key of SITE_DETAIL_FIELDS) fields[key] = "";
  return fields;
}

export function emptySite(name = DEFAULT_SITE_NAME): SiteDocument {
  return {
    kind: SITE_KIND,
    version: 1,
    schemaVersion: 1,
    name: name.trim() || DEFAULT_SITE_NAME,
    fields: blankSiteDetails(),
    links: [],
  };
}

function text(value: unknown, cap: number): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, cap);
}

function readTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags: string[] = [];
  for (const item of value) {
    const raw = typeof item === "string" ? item : typeof item === "number" || typeof item === "boolean" ? String(item) : "";
    const tag = raw.trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags.length > 0 ? tags : undefined;
}

function readNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const name = text(item, 200).trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length >= MAX_SITE_NAMES) break;
  }
  return out;
}

function readPicks(value: unknown): RowPick[] {
  if (!Array.isArray(value)) return [];
  const out: RowPick[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const id = text((item as Record<string, unknown>).id, 80);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: text((item as Record<string, unknown>).label, 1000) });
    if (out.length >= MAX_ROW_PICKS) break;
  }
  return out;
}

export function emptyRowChoice(names: readonly string[] = []): RowChoice {
  return { match: readNames([...names]), add: [], omit: [], vlans: [] };
}

/**
 * The links in a package file. A link that is not a safe library path is
 * dropped, as is a second link to the same document.
 *
 * A link that has `rows` in any form stays limited to rows. A damaged choice
 * reads as no rows, never as the whole document.
 */
export function readSiteLinks(value: unknown): SiteLink[] {
  if (!Array.isArray(value)) return [];
  const out: SiteLink[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (out.length >= MAX_SITE_LINKS) break;
    const record = typeof item === "string" ? { path: item } : item;
    if (!record || typeof record !== "object" || Array.isArray(record)) continue;
    const path = siteLinkPath((record as Record<string, unknown>).path);
    if (!path || seen.has(path.toLowerCase())) continue;
    seen.add(path.toLowerCase());
    const rowsIn = (record as Record<string, unknown>).rows;
    if (rowsIn == null || !canChooseRows(path)) {
      out.push({ path });
      continue;
    }
    const rows = typeof rowsIn === "object" && !Array.isArray(rowsIn) ? (rowsIn as Record<string, unknown>) : {};
    out.push({
      path,
      rows: {
        match: readNames(rows.match),
        add: readPicks(rows.add),
        omit: readPicks(rows.omit),
        vlans: siteLinkKind(path) === "ipplans" ? readPicks(rows.vlans) : [],
      },
    });
  }
  return out;
}

/** A valid package, or null when the value is not one. Unknown fields are dropped. */
export function normalizeSite(value: unknown): SiteDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== SITE_KIND) return null;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if (record.version !== 1 && record.schemaVersion !== 1) return null;
  const fieldsIn =
    record.fields && typeof record.fields === "object" && !Array.isArray(record.fields) ? (record.fields as Record<string, unknown>) : {};
  const fields = blankSiteDetails();
  for (const key of SITE_DETAIL_FIELDS) fields[key] = text(fieldsIn[key], FIELD_TEXT_CAP);
  const tags = readTags(record.tags);
  return {
    kind: SITE_KIND,
    version: 1,
    schemaVersion: 1,
    name: text(record.name, 200) || DEFAULT_SITE_NAME,
    fields,
    links: readSiteLinks(record.links),
    ...(tags ? { tags } : {}),
    ...readWarningsMuted(record),
  };
}

export function withSiteField(doc: SiteDocument, id: SiteDetailField, value: string): SiteDocument {
  return { ...doc, fields: { ...doc.fields, [id]: text(value, FIELD_TEXT_CAP) } };
}

export function siteLinkOf(doc: Pick<SiteDocument, "links">, path: string): SiteLink | undefined {
  return doc.links.find((link) => sameSitePath(link.path, path));
}

/** Add documents at the end, in the order given. One already in the package, or not a library document, is skipped. */
export function addSiteLinks(doc: SiteDocument, paths: readonly string[]): SiteDocument {
  const links = readSiteLinks([...doc.links, ...paths.map((path) => ({ path }))]);
  return links.length === doc.links.length ? doc : { ...doc, links };
}

/** Remove links. The linked documents are not touched. */
export function removeSiteLinks(doc: SiteDocument, paths: readonly string[]): SiteDocument {
  const gone = new Set(paths.map((path) => path.toLowerCase()));
  const links = doc.links.filter((link) => !gone.has(link.path.toLowerCase()));
  return links.length === doc.links.length ? doc : { ...doc, links };
}

/** Point one link at another document, in the same place in the list. A row choice stays only with the same type. */
export function replaceSiteLink(doc: SiteDocument, from: string, to: string): SiteDocument {
  const path = siteLinkPath(to);
  if (!path) return doc;
  if (siteLinkOf(doc, path) && !sameSitePath(from, path)) return removeSiteLinks(doc, [from]);
  return {
    ...doc,
    links: doc.links.map((link) =>
      sameSitePath(link.path, from) ? { path, ...(link.rows && siteLinkKind(path) === siteLinkKind(link.path) ? { rows: link.rows } : {}) } : link,
    ),
  };
}

export function withLinkRows(doc: SiteDocument, path: string, rows: RowChoice | null): SiteDocument {
  return {
    ...doc,
    links: doc.links.map((link) => (sameSitePath(link.path, path) ? { path: link.path, ...(rows && canChooseRows(path) ? { rows } : {}) } : link)),
  };
}

/** Move a link one place among the links of its own type. */
export function moveSiteLink(doc: SiteDocument, path: string, direction: "up" | "down"): SiteDocument {
  const kind = siteLinkKind(path);
  const slots = doc.links.map((link, index) => ({ link, index })).filter((item) => siteLinkKind(item.link.path) === kind);
  const at = slots.findIndex((item) => sameSitePath(item.link.path, path));
  const other = slots[direction === "up" ? at - 1 : at + 1];
  if (at < 0 || !other) return doc;
  const links = [...doc.links];
  links[slots[at]!.index] = other.link;
  links[other.index] = slots[at]!.link;
  return { ...doc, links };
}

export function linksOfKind(doc: Pick<SiteDocument, "links">, kind: SiteLinkKind): SiteLink[] {
  return doc.links.filter((link) => siteLinkKind(link.path) === kind);
}

/** The document's file name without its folder or extension. */
export function linkName(path: string): string {
  const base = path.split("/").pop() ?? path;
  const kind = siteLinkKind(base);
  return (kind ? base.slice(0, -SITE_LINK_INFO[kind].ext.length) : base) || base;
}

/** The site details with text, as Field and Value rows. */
export function filledSiteDetails(doc: Pick<SiteDocument, "fields">): [string, string][] {
  return SITE_DETAIL_SPECS.filter((spec) => doc.fields[spec.id].trim()).map((spec) => [spec.label, doc.fields[spec.id].trim()]);
}

/** Rack elevation site fields that fill the same detail of a package. */
export const RACK_DETAIL_FIELDS: readonly (readonly [SiteDetailField, string])[] = [
  ["siteName", "site"],
  ["address", "address"],
  ["contact", "contact"],
  ["contactDetails", "contactDetails"],
];

/** The empty site details a linked rack elevation could fill. Null when there are none. */
export function detailsFromRack(doc: Pick<SiteDocument, "fields">, rackFields: Readonly<Record<string, string>>): Partial<SiteDetails> | null {
  const out: Partial<SiteDetails> = {};
  for (const [detail, field] of RACK_DETAIL_FIELDS) {
    const value = rackFields[field]?.trim() ?? "";
    if (value && !doc.fields[detail].trim()) out[detail] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** File name for a package name. Characters a file system refuses become "-". */
export function siteFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"|?*\\/]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const base = cleaned || DEFAULT_SITE_NAME;
  return base.toLowerCase().endsWith(SITE_EXT) ? base : `${base}${SITE_EXT}`;
}

/** The file name without the folder or `.site.json`. */
export function siteStem(fileName: string): string {
  const base = fileName.split("/").pop() ?? fileName;
  return base.replace(/\.site\.json$/i, "") || DEFAULT_SITE_NAME;
}

/** Linked documents as rows: type, name, path, and what is included. */
export function siteCsvRows(doc: SiteDocument): string[][] {
  const rows = [["Type", "Name", "Path", "Included"]];
  for (const kind of SITE_LINK_KINDS) {
    for (const link of linksOfKind(doc, kind)) {
      rows.push([SITE_LINK_INFO[kind].one, linkName(link.path), link.path, link.rows ? "Only this site's rows" : "Whole document"]);
    }
  }
  return rows;
}

/** A package on the library list. */
export type SiteSummary = {
  path: string;
  name: string;
  mtimeMs: number;
  /** Linked documents. */
  documents: number;
  siteName: string;
  siteCode: string;
  /** The address, contacts, and linked document names, for dashboard search. */
  details: string[];
  /** Library paths of the linked documents. */
  links: string[];
  preview: string;
  tags: string[];
};

/** A package that links a document. */
export type SiteUse = { path: string; name: string };
