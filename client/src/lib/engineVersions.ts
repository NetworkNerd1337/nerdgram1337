/**
 * Engine versions baked in by Vite from the installed packages.
 * They are not typed by hand.
 */

import { mermaidEngineLabel, mermaidEngineReleaseUrl } from "./mermaidVersion";

declare const __NERDGRAM_MARKMAP_LIB_VERSION__: string | undefined;
declare const __NERDGRAM_MARKMAP_VIEW_VERSION__: string | undefined;
declare const __NERDGRAM_THREE_VERSION__: string | undefined;

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export type EngineEntry = {
  term: string;
  label: string;
  href: string | null;
};

function clean(value: string | null | undefined): string | null {
  const version = value?.trim() ?? "";
  return SEMVER.test(version) ? version : null;
}

function injected(value: string | undefined): string | null {
  return typeof value === "string" ? clean(value) : null;
}

export function bundledMarkmapLibVersion(): string | null {
  return injected(typeof __NERDGRAM_MARKMAP_LIB_VERSION__ === "string" ? __NERDGRAM_MARKMAP_LIB_VERSION__ : undefined);
}

export function bundledMarkmapViewVersion(): string | null {
  return injected(typeof __NERDGRAM_MARKMAP_VIEW_VERSION__ === "string" ? __NERDGRAM_MARKMAP_VIEW_VERSION__ : undefined);
}

export function bundledThreeVersion(): string | null {
  return injected(typeof __NERDGRAM_THREE_VERSION__ === "string" ? __NERDGRAM_THREE_VERSION__ : undefined);
}

export function markmapEngineReleaseUrl(version: string | null = bundledMarkmapLibVersion()): string | null {
  const cleaned = clean(version);
  if (!cleaned) return null;
  return `https://github.com/markmap/markmap/releases/tag/${encodeURIComponent(`markmap-lib@${cleaned}`)}`;
}

/** three's tags are `r180` for package version `0.180.0`. */
export function threeEngineReleaseUrl(version: string | null = bundledThreeVersion()): string | null {
  const cleaned = clean(version);
  if (!cleaned) return null;
  const minor = cleaned.split(".")[1];
  if (!minor) return null;
  return `https://github.com/mrdoob/three.js/releases/tag/r${minor}`;
}

export const CAPOBIANCO_LINKEDIN = "https://ca.linkedin.com/in/john-capobianco-644a1515";
export const MIND_NMAP_URL = "https://github.com/automateyournetwork/mind_nmap";

/** Mermaid, Markmap, and three.js, in that order. A missing install is left out. */
export function bundledEngineEntries(): EngineEntry[] {
  const entries: EngineEntry[] = [];
  const mermaid = mermaidEngineLabel();
  if (mermaid) entries.push({ term: "Engine", label: mermaid, href: mermaidEngineReleaseUrl() });
  const lib = bundledMarkmapLibVersion();
  const view = bundledMarkmapViewVersion();
  if (lib || view) {
    const parts = [lib ? `markmap-lib ${lib}` : "", view ? `markmap-view ${view}` : ""].filter(Boolean);
    entries.push({ term: "Markmap", label: parts.join(" · "), href: markmapEngineReleaseUrl(lib ?? view) });
  }
  const three = bundledThreeVersion();
  if (three) entries.push({ term: "Three.js", label: `Three.js ${three}`, href: threeEngineReleaseUrl(three) });
  return entries;
}
