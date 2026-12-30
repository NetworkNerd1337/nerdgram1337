import type { SiteCrossLink } from "../../../server/src/sites/crossLinks.ts";

const KEY = "nerdgram.siteLinks.dismissed";
/** Packages whose dismissed links are remembered. The oldest is forgotten first. */
const MAX_SITES = 100;

export function linkKey(link: { from: string; to: string }): string {
  return `${link.from}\n${link.to}`;
}

/** How many documents are missing a link they could check with. */
export function unlinkedCount(unlinked: readonly SiteCrossLink[]): number {
  return new Set(unlinked.flatMap((link) => [link.from, link.to])).size;
}

type Dismissed = [site: string, links: string[]][];

function read(): Dismissed {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is Dismissed[number] => Array.isArray(item) && typeof item[0] === "string" && Array.isArray(item[1])) : [];
  } catch {
    return [];
  }
}

/** The missing links someone closed the notice for. A link that is not among them shows it again. */
export function dismissedLinks(site: string): ReadonlySet<string> {
  return new Set(read().find(([path]) => path === site)?.[1] ?? []);
}

export function dismissLinks(site: string, unlinked: readonly SiteCrossLink[]): ReadonlySet<string> {
  const links = unlinked.map(linkKey);
  try {
    localStorage.setItem(KEY, JSON.stringify([...read().filter(([path]) => path !== site), [site, links]].slice(-MAX_SITES)));
  } catch {
    // Private windows can refuse storage. The notice still closes for this visit.
  }
  return new Set(links);
}
