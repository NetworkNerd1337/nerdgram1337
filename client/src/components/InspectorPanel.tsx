import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { INSPECT_KINDS, inspectTags, type InspectDocuments, type InspectEntry, type InspectKind } from "../../../server/src/diagramInspect.ts";
import type { TagTarget } from "../lib/ipPlanLink";
import { addElementTags, elementTags, inspectorHeading, parseTagInput, removeElementTag, tagSuggestionsFor } from "../lib/inspector";
import { ipPlanEditHref } from "../lib/ipPlanPaths";
import { cableMapEditHref } from "../lib/cablePaths";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import { racksEditHref } from "../lib/rackPaths";
import type { LinkedDocumentKey } from "../../../server/src/linkedDocuments.ts";
import { MenuButton, type MenuItem } from "./LinkedDataBar";

type SectionText = { title: string; lens: string; empty: (noun: string) => string; open: string; href: (path: string) => string };

const SECTION_TEXT: Record<InspectKind, SectionText> = {
  physical: {
    title: "Physical",
    lens: "physical",
    empty: (noun) => (noun === "node" ? "No cable or device on this node." : `No cable on this ${noun}.`),
    open: "Open in cable map",
    href: cableMapEditHref,
  },
  switching: { title: "Switching", lens: "switching", empty: (noun) => `No VLAN on this ${noun}.`, open: "Open in IP plan", href: ipPlanEditHref },
  routing: { title: "Routing", lens: "routing", empty: (noun) => `No subnet or VRF on this ${noun}.`, open: "Open in IP plan", href: ipPlanEditHref },
  wan: { title: "WAN", lens: "wan", empty: (noun) => `No circuit on this ${noun}.`, open: "Open in circuit inventory", href: circuitInventoryEditHref },
};

/**
 * Everything linked to one node or link: what the linked documents say about
 * its tags, grouped by lens, and its tags as chips to remove or add. Tag edits
 * change the source through `onSource`, so they save and undo like typing.
 */
export function InspectorPanel({
  target,
  targets,
  source,
  readOnly,
  documents,
  addFrom,
  onSource,
  onShowInCode,
  onClose,
  focusTag = 0,
}: {
  target: TagTarget;
  targets: readonly TagTarget[];
  source: string;
  readOnly: boolean;
  documents: InspectDocuments;
  addFrom: MenuItem[];
  onSource: (next: string) => void;
  onShowInCode: () => void;
  onClose: () => void;
  /** A new number puts the cursor in the tag box, for Add tag in the preview's menu. */
  focusTag?: number;
}) {
  const tagBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusTag > 0) tagBox.current?.focus();
  }, [focusTag]);
  const headingId = useId();
  const listId = useId();
  const [draft, setDraft] = useState("");
  const tags = elementTags(source, target);
  const entries = inspectTags(tags, documents);
  const suggestions = tagSuggestionsFor(source, tags);
  const noun = target.kind === "node" ? "node" : "link";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("[role='dialog'][aria-modal='true'], dialog[open]")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const addDraft = () => {
    const next = parseTagInput(draft);
    if (next.length === 0) return;
    const result = addElementTags(source, target.ref, next);
    if (result.added > 0) onSource(result.source);
    setDraft("");
  };

  const byKind = (kind: InspectKind) => entries.filter((entry) => entry.kind === kind);

  return (
    <aside
      className="inspector-panel"
      role="complementary"
      aria-labelledby={headingId}
      data-testid="inspector"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <header className="inspector-head">
        <div className="inspector-head-text">
          <h2 id={headingId} className="inspector-title">
            {inspectorHeading(target, targets)}
          </h2>
          <code className="inspector-ref">{target.ref}</code>
        </div>
        <button type="button" className="banner-dismiss inspector-close" aria-label="Close inspector" onClick={onClose}>
          ×
        </button>
      </header>

      <div className="inspector-body">
        {INSPECT_KINDS.map((kind) => (
          <InspectorSection key={kind} kind={kind} entries={byKind(kind)} noun={noun} />
        ))}

        <section className="inspector-section inspector-tags" aria-label="Tags">
          <h3 className="inspector-section-title">Tags</h3>
          {tags.length === 0 ? <p className="inspector-empty">No tags on this {noun}.</p> : null}
          <ul className="inspector-chips">
            {tags.map((tag) => (
              <li key={tag} className="inspector-chip">
                <code>{tag}</code>
                {readOnly ? null : (
                  <button
                    type="button"
                    className="inspector-chip-remove"
                    aria-label={`Remove tag ${tag}`}
                    title={`Remove tag ${tag}`}
                    onClick={() => {
                      const result = removeElementTag(source, target.ref, tag);
                      if (result.removed > 0) onSource(result.source);
                    }}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
          {readOnly ? null : (
            <form
              className="inspector-add"
              onSubmit={(event) => {
                event.preventDefault();
                addDraft();
              }}
            >
              <input
                ref={tagBox}
                type="text"
                aria-label="New tag"
                placeholder="Add a tag, such as l2 or vlan:10"
                list={listId}
                value={draft}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setDraft(event.target.value)}
              />
              <datalist id={listId}>
                {suggestions.map((tag) => (
                  <option key={tag} value={tag} />
                ))}
              </datalist>
              <button type="submit" className="btn btn-ghost" disabled={parseTagInput(draft).length === 0}>
                Add tag
              </button>
            </form>
          )}
        </section>
      </div>

      <footer className="inspector-actions">
        <button type="button" className="btn btn-ghost" onClick={onShowInCode}>
          Show in code
        </button>
        {readOnly || addFrom.length === 0 ? null : (
          <MenuButton label="Add from" className="btn btn-ghost" testId="inspector-add-from" menuLabel="Add from" items={addFrom} />
        )}
      </footer>
    </aside>
  );
}

/** Where an entry's document opens. A section that mixes tools, such as Physical with cables and devices, opens each in its own tool. */
const OPEN_BY_SOURCE: Partial<Record<LinkedDocumentKey, { open: string; href: (path: string) => string }>> = {
  rackElevations: { open: "Open in rack elevation", href: racksEditHref },
};

function InspectorSection({ kind, entries, noun }: { kind: InspectKind; entries: InspectEntry[]; noun: string }) {
  const text = SECTION_TEXT[kind];
  const opens = new Map<string, { path: string; open: string; href: (path: string) => string }>();
  for (const entry of entries) {
    if (!entry.path) continue;
    const target = (entry.source && OPEN_BY_SOURCE[entry.source]) || text;
    const key = `${target.open}\n${entry.path}`;
    if (!opens.has(key)) opens.set(key, { path: entry.path, open: target.open, href: target.href });
  }
  const links = [...opens.values()];
  return (
    <section className="inspector-section" aria-label={text.title} data-testid={`inspector-${kind}`}>
      <h3 className="inspector-section-title">
        <span className={`lens-dot lens-dot-${text.lens}`} aria-hidden="true" />
        {text.title}
      </h3>
      {entries.length === 0 ? <p className="inspector-empty">{text.empty(noun)}</p> : null}
      {entries.map((entry, index) => (
        <div key={`${entry.tag}:${index}`} className={`inspector-entry${entry.known ? "" : " is-unknown"}`}>
          <strong className="inspector-entry-head">
            {entry.known ? null : <span aria-hidden="true">⚠ </span>}
            {entry.lines[0]}
          </strong>
          {entry.lines.slice(1).map((line, lineIndex) => (
            <span key={lineIndex} className="inspector-entry-line">
              {line}
            </span>
          ))}
        </div>
      ))}
      {links.map((link) => (
        <Link key={`${link.open}:${link.path}`} className="docs-link inspector-open" to={link.href(link.path)} title={link.path}>
          {link.open}
          {links.filter((other) => other.open === link.open).length > 1 ? ` · ${link.path.split("/").pop()}` : ""}
        </Link>
      ))}
    </section>
  );
}
