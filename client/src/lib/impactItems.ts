/** The chosen things in Impact view's address. This file imports no app code, because the API client uses it. */
import type { ImpactSubject } from "../../../server/src/impact.ts";

/** One chosen thing. The id is its row id, or its name in a link a person wrote. */
export type ImpactItem = { kind: string; path: string; id: string };

/** kind, path, and id, once for each item. The API reads the same query. */
export function impactQuery(items: readonly ImpactItem[]): string {
  return new URLSearchParams(items.flatMap(({ kind, path, id }) => [["kind", kind], ["path", path], ["id", id]])).toString();
}

/** The chosen things in an address. A set with a missing part is left out. */
export function impactItems(params: URLSearchParams): ImpactItem[] {
  const [paths, ids] = [params.getAll("path"), params.getAll("id")];
  return params
    .getAll("kind")
    .map((kind, index) => ({ kind, path: paths[index] ?? "", id: ids[index] ?? "" }))
    .filter((item) => item.kind && item.path && item.id);
}

/** True when the subject is this chosen thing, by its row id or its name. */
export function isImpactItem(item: ImpactItem, subject: Pick<ImpactSubject, "kind" | "path" | "id" | "name">): boolean {
  return item.kind === subject.kind && item.path === subject.path && (item.id === subject.id || item.id.trim().toLowerCase() === subject.name.toLowerCase());
}
