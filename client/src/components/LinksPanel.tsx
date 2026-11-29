import type { DiagramLinkRow } from "./DiagramInfoPanel";
import { libraryLinkMark } from "../../../server/src/diagramLinks.ts";

type LinksPanelProps = {
  currentPath: string;
  knownPaths: readonly string[] | null;
  linksTo: readonly DiagramLinkRow[];
  linkedFrom: readonly DiagramLinkRow[];
  onOpenDiagram?: (path: string) => void;
  onClose: () => void;
};

/** Outgoing links and backlinks for the open diagram. Links stay in this library. */
export function LinksPanel({
  currentPath,
  knownPaths,
  linksTo,
  linkedFrom,
  onOpenDiagram,
  onClose,
}: LinksPanelProps) {
  return (
    <aside className="diagram-info links-panel" aria-label="Links">
      <div className="diagram-info-head">
        <h2>Links</h2>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="dialog-note">Links work between diagrams in the same library.</p>
      <section className="info-links" aria-label="Outgoing links">
        <h3>Links to</h3>
        {linksTo.length === 0 ? (
          <p>This diagram does not link to another diagram in this library.</p>
        ) : (
          <ul>
            {linksTo.map((link) => {
              const note = link.target ? libraryLinkMark(link.target, currentPath, knownPaths) : null;
              return (
                <li key={`${link.target ?? link.label}:${link.line ?? ""}`}>
                  {link.path && !link.broken && onOpenDiagram ? (
                    <button type="button" className="link-row" onClick={() => onOpenDiagram(link.path as string)}>
                      {link.label}
                    </button>
                  ) : (
                    <span className="link-row is-unavailable">{link.label}</span>
                  )}
                  {note ? <p className="link-row-note">{note.label}</p> : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="info-links" aria-label="Backlinks">
        <h3>Linked from</h3>
        {linkedFrom.length === 0 ? (
          <p>No other diagram in this library links here.</p>
        ) : (
          <ul>
            {linkedFrom.map((link) => (
              <li key={link.path ?? link.label}>
                {link.path && onOpenDiagram ? (
                  <button type="button" className="link-row" onClick={() => onOpenDiagram(link.path as string)}>
                    {link.label}
                  </button>
                ) : (
                  <span className="link-row is-unavailable">{link.label}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
