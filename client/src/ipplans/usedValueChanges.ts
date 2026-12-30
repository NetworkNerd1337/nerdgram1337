import { canonicalPrefix } from "../../../server/src/ipplans/address.ts";
import { readVlanId } from "../../../server/src/ipplans/grid.ts";
import type { IpPlanRetag, IpPlanUsage } from "../../../server/src/ipplans/links.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { usedDiagram, usedDocument, type UsedChange, type UsedDocument } from "../lib/linkedIdChanges";

export type UsedPlanChange = UsedChange<IpPlanRetag>;

/** The first VLAN ID or prefix this edit changes, used or not, or blank. */
export function changedValue(before: IpPlanDocument, after: IpPlanDocument): string {
  const vlans = new Map(after.vlans.map((row) => [row.id, readVlanId(row.vlanId)]));
  for (const row of before.vlans) {
    const from = readVlanId(row.vlanId);
    const to = vlans.get(row.id) ?? null;
    if (from !== null && to !== null && to !== from) return `VLAN ${from}`;
  }
  const subnets = new Map(after.subnets.map((row) => [row.id, canonicalPrefix(row.prefix)]));
  for (const row of before.subnets) {
    const from = canonicalPrefix(row.prefix);
    const to = subnets.get(row.id);
    if (from && to && to !== from) return from;
  }
  return "";
}

/**
 * VLAN IDs and prefixes that other documents use and that this edit changes,
 * matched by row. A blank or unreadable new value is not offered as a rewrite.
 */
export function usedValueChanges(before: IpPlanDocument, after: IpPlanDocument, usage: IpPlanUsage | null): UsedPlanChange[] {
  if (!usage) return [];
  const out: UsedPlanChange[] = [];
  const diagrams = (paths: readonly string[], uses: (element: IpPlanUsage["diagrams"][number]["elements"][number]) => boolean): UsedDocument[] =>
    paths.map((path) => {
      const diagram = usage.diagrams.find((item) => item.path === path);
      return usedDiagram(path, diagram?.title ?? "", diagram?.elements.filter(uses).length ?? 0);
    });
  const vlansAfter = new Map(after.vlans.map((row) => [row.id, row]));
  for (const row of before.vlans) {
    const from = readVlanId(row.vlanId);
    const next = vlansAfter.get(row.id);
    if (from === null || !next) continue;
    const to = readVlanId(next.vlanId);
    if (to === null || to === from || out.some((item) => item.retag.from === from)) continue;
    const documents = [
      ...diagrams(usage.vlans[String(from)] ?? [], (element) => element.vlans.includes(from)),
      ...(usage.documents ?? []).filter((use) => use.id === String(from)).map(usedDocument),
    ];
    if (documents.length > 0) out.push({ retag: { kind: "vlan", from, to }, from: `VLAN ${from}`, to: `VLAN ${to}`, documents });
  }
  const subnetsAfter = new Map(after.subnets.map((row) => [row.id, row]));
  for (const row of before.subnets) {
    const from = canonicalPrefix(row.prefix);
    const next = subnetsAfter.get(row.id);
    if (!from || !next) continue;
    const to = canonicalPrefix(next.prefix);
    if (!to || to === from) continue;
    const documents = diagrams(usage.subnets[from] ?? [], (element) => element.subnets.includes(from));
    if (documents.length > 0) out.push({ retag: { kind: "subnet", from, to }, from, to, documents });
  }
  return out;
}
