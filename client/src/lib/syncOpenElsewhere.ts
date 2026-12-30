import type { SyncSummary } from "../types";
import type { LockDocumentKind } from "./editorLock";

const KINDS: [string, LockDocumentKind][] = [
  [".cablemap.json", "cable map"],
  [".circuits.json", "circuit inventory"],
  [".runbook.json", "change runbook"],
  [".racks.json", "rack elevation"],
  [".ipplan.json", "IP and VLAN plan"],
  [".site.json", "site package"],
];

function kindOf(path: string): LockDocumentKind {
  const lower = path.toLowerCase();
  return KINDS.find(([end]) => lower.endsWith(end))?.[1] ?? "diagram";
}

/** Up to two names, then a count. A teammate with no name entered is counted, not named. */
function peopleText(people: readonly string[]): { text: string; many: boolean } {
  const named = people.filter(Boolean).sort((a, b) => a.localeCompare(b));
  const unnamed = people.length - named.length;
  if (named.length === 0) return { text: "Someone else", many: false };
  const shown = named.slice(0, people.length > 2 ? 1 : 2);
  const rest = named.length - shown.length + unnamed;
  if (rest > 0) return { text: `${shown.join(", ")} and ${rest} ${rest === 1 ? "other" : "others"}`, many: true };
  return { text: shown.join(" and "), many: shown.length > 1 };
}

export type OpenElsewhereNotice = { who: string; text: string };

/**
 * What an editor says about a file that is open in another NerdGram on the same
 * repository. Null when there is nothing to say.
 */
export function openElsewhereNotice(summary: SyncSummary | null, path: string): OpenElsewhereNotice | null {
  const elsewhere = summary?.openElsewhere;
  if (!summary?.enabled || !elsewhere || elsewhere.state === "off") return null;
  const kind = kindOf(path);
  if (elsewhere.state === "unknown") {
    return { who: "", text: `NerdGram cannot reach ${summary.place}, so it cannot tell whether someone else has this ${kind} open.` };
  }
  // The same name can be stored in two Unicode forms on two operating systems.
  const same = path.normalize("NFC");
  const file = elsewhere.files.find((item) => item.path.normalize("NFC") === same);
  if (!file) return null;
  const after = "If it changes in both places, Git sync asks which copy to keep.";
  if (file.people.length === 0) return { who: "You", text: `have this ${kind} open on another computer. ${after}` };
  const { text, many } = peopleText(file.people);
  return { who: text, text: `${many ? "have" : "has"} this ${kind} open. ${after}` };
}
