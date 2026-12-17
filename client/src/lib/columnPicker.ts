/**
 * State for the side-by-side column picker. "all" is every column in its
 * standard order. "chosen" is the columns to export, in the order the user set.
 * Every function returns a new list and never repeats a column.
 */

export type PickerColumn = { id: string; label: string };

/** Columns not chosen yet, in the standard order. */
export function availableColumns<T extends PickerColumn>(all: readonly T[], chosen: readonly string[]): T[] {
  const taken = new Set(chosen);
  return all.filter((column) => !taken.has(column.id));
}

/** Add columns to the end of the chosen list, in the standard order. */
export function addColumns(all: readonly PickerColumn[], chosen: readonly string[], ids: readonly string[]): string[] {
  const taken = new Set(chosen);
  const wanted = new Set(ids);
  const added = all.filter((column) => wanted.has(column.id) && !taken.has(column.id)).map((column) => column.id);
  return [...chosen, ...added];
}

/** Every column: the ones already chosen keep their order, the rest follow in the standard order. */
export function addAllColumns(all: readonly PickerColumn[], chosen: readonly string[]): string[] {
  return addColumns(
    all,
    chosen,
    all.map((column) => column.id),
  );
}

export function removeColumns(chosen: readonly string[], ids: readonly string[]): string[] {
  const drop = new Set(ids);
  return chosen.filter((id) => !drop.has(id));
}

/**
 * Move the given chosen columns one place up or down as a block. A column
 * already at the edge stays, and the others do not jump over it.
 */
export function moveColumns(chosen: readonly string[], ids: readonly string[], direction: "up" | "down"): string[] {
  const moving = new Set(ids);
  const next = [...chosen];
  if (direction === "up") {
    for (let index = 1; index < next.length; index += 1) {
      if (moving.has(next[index]!) && !moving.has(next[index - 1]!)) {
        [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
      }
    }
  } else {
    for (let index = next.length - 2; index >= 0; index -= 1) {
      if (moving.has(next[index]!) && !moving.has(next[index + 1]!)) {
        [next[index + 1], next[index]] = [next[index]!, next[index + 1]!];
      }
    }
  }
  return next;
}

/** True when some of the given chosen columns can still move that way. */
export function canMoveColumns(chosen: readonly string[], ids: readonly string[], direction: "up" | "down"): boolean {
  if (ids.length === 0) return false;
  const moved = moveColumns(chosen, ids, direction);
  return moved.some((id, index) => id !== chosen[index]);
}

/** Ids between two items of a list, both included, for Shift+click and Shift+arrow. */
export function rangeIds(list: readonly PickerColumn[], fromId: string, toId: string): string[] {
  const from = list.findIndex((column) => column.id === fromId);
  const to = list.findIndex((column) => column.id === toId);
  if (from < 0 || to < 0) return to >= 0 ? [toId] : [];
  const [start, end] = from <= to ? [from, to] : [to, from];
  return list.slice(start, end + 1).map((column) => column.id);
}

/** Keep only known ids, once each, in the order given. */
export function cleanChosen(all: readonly PickerColumn[], chosen: readonly string[]): string[] {
  const known = new Set(all.map((column) => column.id));
  const seen = new Set<string>();
  return chosen.filter((id) => {
    if (!known.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
