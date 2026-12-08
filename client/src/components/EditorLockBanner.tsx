import type { RemoteLockAlert } from "../lib/editorLock";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { formatDateTime } from "../lib/formatTime";
import { Modal } from "./Modal";

type EditorLockBannerProps = {
  note: string;
  /** Set when another instance holds the diagram. The banner uses the existing alert styles. */
  remote?: RemoteLockAlert | null;
  readOnly: boolean;
  dirty: boolean;
  copyNote: string | null;
  onTakeOver: () => void;
  onSaveCopy: () => void;
};

export function EditorLockBanner({
  note,
  remote,
  readOnly,
  dirty,
  copyNote,
  onTakeOver,
  onSaveCopy,
}: EditorLockBannerProps) {
  const format = useDateTimeFormat();
  const since = remote?.acquiredAt ? formatDateTime(remote.acquiredAt, { format }) : remote?.since;
  return (
    <div className="editor-banner" role={remote ? "alert" : "status"} aria-live={remote ? "assertive" : "polite"} data-testid="editor-lock-banner">
      {remote ? (
        <div data-testid="instance-lock-alert">
          <strong>{remote.diagramName}</strong> is open on <strong>{remote.instanceName}</strong>
          {remote.hostname ? ` (${remote.hostname})` : ""} since {since}. Try again when it's closed.
        </div>
      ) : note ? (
        <div>{note}</div>
      ) : null}
      {readOnly ? (
        <div className="editor-banner-actions">
          <button type="button" className="btn btn-primary" onClick={onTakeOver}>
            Take over editing
          </button>
          {dirty ? (
            <button type="button" className="btn btn-ghost" onClick={onSaveCopy}>
              Save a copy
            </button>
          ) : null}
        </div>
      ) : null}
      {copyNote ? <div>{copyNote}</div> : null}
    </div>
  );
}

export function TakeoverDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      title="Take over editing?"
      confirmLabel="Take over editing"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="dialog-note">
        This replaces the lock if the other window has stopped refreshing it. A window that is still
        editing keeps the lock, and this one stays read-only.
      </p>
    </Modal>
  );
}
