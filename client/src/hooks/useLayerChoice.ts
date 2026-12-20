import { useCallback, useEffect, useRef, useState } from "react";
import type { LayerChoice } from "../../../server/src/diagramLayers.ts";
import { LAYER_VIEW_STORAGE, readLayerChoice, writeLayerChoice } from "../lib/layerPreview";

/**
 * The layer view stored for this diagram in this browser, and a setter that
 * stores the new one. A pick in another tab is followed here, and `onOutside`
 * runs so the caller can catch up.
 */
export function useLayerChoice(path: string, onOutside?: () => void): [LayerChoice, (choice: LayerChoice) => void] {
  const [override, setOverride] = useState<{ path: string; choice: LayerChoice } | null>(null);
  const choice = override?.path === path ? override.choice : readLayerChoice(path);
  const outsideRef = useRef(onOutside);
  useEffect(() => {
    outsideRef.current = onOutside;
  });
  const setChoice = useCallback(
    (next: LayerChoice) => {
      setOverride({ path, choice: next });
      try {
        writeLayerChoice(path, next);
      } catch {
        // Storage full or blocked: the view still applies until the page closes.
      }
    },
    [path],
  );
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== LAYER_VIEW_STORAGE) return;
      setOverride({ path, choice: readLayerChoice(path) });
      outsideRef.current?.();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [path]);
  return [choice, setChoice];
}
