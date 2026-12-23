import type { ReactNode } from "react";
import { documentWarningsMuted, withWarningsMuted, type MutableWarnings } from "../../../server/src/documentMute.ts";

/**
 * The check warnings under a tool document's table, with Mute warnings, the
 * same switch a diagram's problems list has. The mute is saved in the
 * document, so Diagram health and the dashboard card follow it. Leave
 * `onChange` out where the document cannot be edited.
 */
export function CheckWarnings<T extends MutableWarnings>({
  doc,
  count,
  title,
  className = "",
  onChange,
  children,
}: {
  doc: T;
  count: number;
  /** Replaces the count line. */
  title?: string;
  className?: string;
  onChange?: (next: T) => void;
  children: ReactNode;
}) {
  const muted = documentWarningsMuted(doc);
  const shown = muted || count > 0;
  return (
    <div role="status" aria-live="polite">
      {shown ? (
        <div className={`cable-warnings${className ? ` ${className}` : ""}${muted ? " is-muted" : ""}`}>
          <p className="check-warnings-head">
            <strong>{muted ? "Warnings muted" : (title ?? `${count} ${count === 1 ? "warning" : "warnings"}`)}</strong>
            {onChange ? (
              <button type="button" className="btn btn-ghost" onClick={() => onChange(withWarningsMuted(doc, !muted))}>
                {muted ? "Unmute" : "Mute warnings"}
              </button>
            ) : null}
          </p>
          {muted ? null : children}
        </div>
      ) : null}
    </div>
  );
}
