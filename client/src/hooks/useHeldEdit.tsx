import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Modal } from "../components/Modal";

/**
 * Holds an edit that changes an ID or a name before the editor knows where
 * the document is used and can save it, so the question about the other
 * documents is never missed. `settled` is true once the first read and the
 * edit lock have answered or failed. The
 * held edit runs again then. In a large library that read can take a while,
 * so the dialog also offers to go on without it.
 */
export function useHeldEdit(settled: boolean, onDrop: () => void) {
  const settledRef = useRef(settled);
  const [held, setHeld] = useState<{ what: string; run: () => void } | null>(null);

  useEffect(() => {
    settledRef.current = settled;
    if (!settled || !held) return;
    setHeld(null);
    held.run();
  }, [held, settled]);

  /** Whether an edit that changes `what` must wait. */
  const mustWait = useCallback((changed: boolean) => changed && !settledRef.current, []);
  const hold = useCallback((what: string, run: () => void) => setHeld({ what, run }), []);

  const dialog: ReactNode = held ? (
    <Modal
      title={`Checking where ${held.what} is used`}
      confirmLabel="Change without checking"
      onClose={() => {
        setHeld(null);
        onDrop();
      }}
      onConfirm={() => {
        settledRef.current = true;
        setHeld(null);
        held.run();
      }}
    >
      <p className="dialog-note" role="status">
        NerdGram is reading the library for documents that use it. This closes by itself when it is done, and asks about any it finds.
      </p>
    </Modal>
  ) : null;
  return { mustWait, hold, dialog };
}
