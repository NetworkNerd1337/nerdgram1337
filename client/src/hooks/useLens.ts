import { useCallback, useState } from "react";
import { readLens, writeLens, type LensId } from "../lib/lenses";

/** The lens stored for this diagram in this browser, and a setter that stores the new one. */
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
  return [lens, setLens];
}
