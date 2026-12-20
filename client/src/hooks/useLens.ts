import { useCallback, useEffect, useState } from "react";
import { LENS_STORAGE, readLens, writeLens, type LensId } from "../lib/lenses";

/**
 * The lens stored for this diagram in this browser, and a setter that stores the new one.
 * A pick in another tab, such as the topology view, is followed here too.
 */
export function useLens(path: string): [LensId, (id: LensId) => void] {
  const [override, setOverride] = useState<{ path: string; id: LensId } | null>(null);
  const lens = override?.path === path ? override.id : readLens(path);
  const setLens = useCallback(
    (id: LensId) => {
      setOverride({ path, id });
      writeLens(path, id);
    },
    [path],
  );
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== LENS_STORAGE) return;
      setOverride({ path, id: readLens(path) });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [path]);
  return [lens, setLens];
}
