import { useEffect, useState } from "react";
import { api } from "../api";

/**
 * How many items are in the trash, for the sidebar's Trash link on pages that do not
 * load the trash themselves. It loads again when `reloadKey` changes, such as when the
 * library tree reloads after a delete. If the trash cannot be read, the count stays as it was.
 */
export function useTrashCount(enabled: boolean, reloadKey: unknown): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled || typeof api.trash !== "function") return;
    let dead = false;
    void api
      .trash()
      .then((result) => {
        if (!dead) setCount(result.items.length);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [enabled, reloadKey]);
  return count;
}
