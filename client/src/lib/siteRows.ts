/** Edits to which rows of a shared circuit inventory or IP and VLAN plan a site package includes. */
import type { RowChoice, RowPick } from "../../../server/src/sites/model.ts";

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function without(picks: readonly RowPick[], pick: RowPick): RowPick[] {
  return picks.filter((item) => item.id !== pick.id && !(pick.label.trim() && same(item.label, pick.label)));
}

/** Tick or clear one circuit or subnet. A row that matches a name is left out by hand, and one that does not is added by hand. */
export function setRowIncluded(choice: RowChoice, pick: RowPick, matches: boolean, on: boolean): RowChoice {
  const add = without(choice.add, pick);
  const omit = without(choice.omit, pick);
  if (on) return { ...choice, omit, add: matches ? add : [...add, pick] };
  return { ...choice, add, omit: matches ? [...omit, pick] : omit };
}

/** Tick or clear one VLAN that no included subnet uses. */
export function setVlanIncluded(choice: RowChoice, pick: RowPick, on: boolean): RowChoice {
  const vlans = without(choice.vlans, pick);
  return { ...choice, vlans: on ? [...vlans, pick] : vlans };
}

/** Site names typed one on each line. */
export function namesFromText(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const name = line.trim();
    if (name && !out.some((item) => same(item, name))) out.push(name);
  }
  return out;
}
