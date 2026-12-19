import { useNavigate } from "react-router-dom";
import { flushCableLeave } from "../lib/cableLeave";
import { parentPath } from "../lib/paths";
import { RUNBOOK_NEW_HREF } from "../lib/runbookPaths";
import type { RunbookNewState } from "../pages/RunbookNewPage";
import type { RunbookDocument } from "../../../server/src/runbooks/model.ts";

/**
 * Escalate to change runbook from a tool editor's history. Open edits are saved
 * first, as any other way out of the editor saves them. When they cannot be
 * saved, the editor stays open and `onBlocked` gets a message to show.
 */
export function useEscalateToRunbook(path: string | null, onBlocked: (message: string) => void): (runbook: RunbookDocument) => void {
  const navigate = useNavigate();
  return (runbook) => {
    if (!path) return;
    void (async () => {
      const clean = await flushCableLeave();
      if (!clean) {
        onBlocked("Save or undo the open edits, then escalate to a change runbook again.");
        return;
      }
      const state: RunbookNewState = { runbook, folder: parentPath(path), escalatedFrom: path };
      navigate(RUNBOOK_NEW_HREF, { state });
    })();
  };
}
