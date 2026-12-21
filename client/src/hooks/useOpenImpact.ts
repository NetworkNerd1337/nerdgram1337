import { useNavigate } from "react-router-dom";
import type { ImpactKind } from "../../../server/src/impact.ts";
import { flushCableLeave } from "../lib/cableLeave";
import { impactHref } from "../lib/impactLinks";

/**
 * Open the Impact view on a row from a tool editor. Open edits are saved
 * first, because the view reads saved documents. When they cannot be saved,
 * the editor stays open and `onBlocked` gets a message to show.
 */
export function useOpenImpact(path: string | null, onBlocked: (message: string) => void): ((kind: ImpactKind, id: string) => void) | undefined {
  const navigate = useNavigate();
  if (!path) return undefined;
  return (kind, id) => {
    void flushCableLeave().then((clean) => {
      if (clean) navigate(impactHref(kind, path, id));
      else onBlocked("Save or undo the open edits, then open Impact again.");
    });
  };
}
