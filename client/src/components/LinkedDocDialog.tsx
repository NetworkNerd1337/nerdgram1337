import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import { api } from "../api";
import { cableMapEditHref } from "../lib/cablePaths";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import { racksEditHref } from "../lib/rackPaths";
import { parseDiagram } from "../lib/frontMatter";
import { choiceMatchesQuery, normalizePlanPath, tagTargets, type TagTarget } from "../lib/ipPlanLink";
import {
  addIdTags,
  cableChoices,
  circuitChoices,
  deviceChoices,
  LINKED_KINDS,
  labelsOnIn,
  linkDocumentInSource,
  setLabelsInSource,
  type IdChoice,
  type LinkedDocKind,
  type LinkedDocument,
} from "../lib/linkedDocs";
import { readAstFacts } from "../lib/mermaidFacts";
import { inspectMermaid } from "../lib/mermaidRender";
import { displayName, parentPath } from "../lib/paths";
import { DialogHeader } from "./DialogHeader";
import { DocsLink } from "./DocsLink";
import { ChoiceList } from "./IpPlanLinkDialog";
import { useCloseOnEscape } from "./useCloseOnEscape";

/** A document in the chooser, from the library list. */
type DocItem = { path: string; name: string; count: number; search: string[] };

type KindText = {
  title: string;
  docs: string;
  noun: string;
  nouns: string;
  Nouns: string;
  idNoun: string;
  idNouns: string;
  IdNouns: string;
  /** Null for rack elevations, which draw no labels. */
  labelText: string | null;
  /** What the tags go on. */
  targetNoun: string;
  targetNouns: string;
  findPlaceholder: string;
  newHref: string;
  startText: string;
  editHref: (path: string) => string;
  openText: string;
  list: () => Promise<DocItem[]>;
  read: (path: string) => Promise<LinkedDocument>;
  choices: (document: LinkedDocument) => IdChoice[];
  emptyIds: string;
  idPlaceholder: string;
  note: string;
};

const KINDS: Record<LinkedDocKind, KindText> = {
  cable: {
    title: "Add from cable map",
    docs: "/docs/docs/features.md#link-a-diagram-to-a-cable-map",
    noun: "cable map",
    nouns: "cable maps",
    Nouns: "Cable maps",
    idNoun: "cable",
    idNouns: "cables",
    IdNouns: "Cables",
    labelText: "Show cable labels on the diagram",
    targetNoun: "link",
    targetNouns: "links",
    findPlaceholder: "Name, folder, or Cable ID",
    newHref: "/tools/cables/new",
    startText: "Start a cable map",
    editHref: cableMapEditHref,
    openText: "Open cable map",
    list: async () =>
      (await api.listCableMaps()).maps.map((map) => ({ path: map.path, name: map.name, count: map.runs, search: [...map.labels, ...(map.tags ?? [])] })),
    read: async (path) => (await api.readCableMap(path)).document,
    choices: (document) => cableChoices(document as CableMapDocument),
    emptyIds: "This cable map has no runs or fiber trunks with a Cable ID yet.",
    idPlaceholder: "Cable ID, media, length, or end",
    note: "Adding tags links this cable map to the diagram and turns layered views on. Cable labels show the Cable ID, media, and length from the map, and follow the map when it changes.",
  },
  circuit: {
    title: "Add from circuit inventory",
    docs: "/docs/docs/features.md#link-a-diagram-to-a-circuit-inventory",
    noun: "circuit inventory",
    nouns: "circuit inventories",
    Nouns: "Circuit inventories",
    idNoun: "circuit",
    idNouns: "circuits",
    IdNouns: "Circuits",
    labelText: "Show circuit labels on the diagram",
    targetNoun: "link",
    targetNouns: "links",
    findPlaceholder: "Name, folder, circuit ID, or carrier",
    newHref: "/tools/circuits/new",
    startText: "Start a circuit inventory",
    editHref: circuitInventoryEditHref,
    openText: "Open inventory",
    list: async () =>
      (await api.listCircuitInventories()).inventories.map((inventory) => ({
        path: inventory.path,
        name: inventory.name,
        count: inventory.circuits,
        search: [...inventory.circuitIds, ...inventory.carriers, ...(inventory.tags ?? [])],
      })),
    read: async (path) => (await api.readCircuitInventory(path)).document,
    choices: (document) => circuitChoices(document as CircuitInventoryDocument),
    emptyIds: "This inventory has no circuits with a circuit ID yet.",
    idPlaceholder: "Circuit ID, carrier, bandwidth, or site",
    note: "Adding tags links this inventory to the diagram and turns layered views on. Circuit labels show the carrier, bandwidth, and circuit ID, with a warning when a term ends within 90 days. They follow the inventory when it changes.",
  },
  rack: {
    title: "Add from rack elevation",
    docs: "/docs/docs/features.md#link-a-diagram-to-a-rack-elevation",
    noun: "rack elevation",
    nouns: "rack elevations",
    Nouns: "Rack elevations",
    idNoun: "device",
    idNouns: "devices",
    IdNouns: "Devices",
    labelText: null,
    targetNoun: "node",
    targetNouns: "nodes",
    findPlaceholder: "Name, folder, site, or device",
    newHref: "/tools/racks/new",
    startText: "Start a rack elevation",
    editHref: racksEditHref,
    openText: "Open rack elevation",
    list: async () =>
      (await api.listRackElevations()).elevations.map((elevation) => ({
        path: elevation.path,
        name: elevation.name,
        count: elevation.devices,
        search: [elevation.site, elevation.room, elevation.tenant, ...elevation.rackNames, ...elevation.deviceNames, ...(elevation.tags ?? [])],
      })),
    read: async (path) => (await api.readRackElevation(path)).document,
    choices: (document) => deviceChoices(document as RackElevationDocument),
    emptyIds: "This rack elevation has no devices with a name yet.",
    idPlaceholder: "Device name, rack, role, or model",
    note: "Adding tags links this rack elevation to the diagram and turns layered views on. A device tag names a node's device, so the inspector shows its rack, units, face, status, and power feeds. Device tags do not change the view. Choosing a device also picks a node with the same name.",
  },
};

type Stage = "doc" | "ids";

/**
 * Add from cable map, Add from circuit inventory, or Add from rack elevation.
 * Step 1 picks a document in this library. Step 2 picks its cables, circuits,
 * or devices and the links or nodes that get them. Applying links the
 * document in front matter, turns layers on, writes `cable:`, `circuit:`, or
 * `device:` tags, and can turn labels on.
 */
export function LinkedDocDialog({
  kind,
  source,
  linked,
  onUnlink,
  onClose,
  onApply,
}: {
  kind: LinkedDocKind;
  source: string;
  /** Paths of the documents of this kind the diagram already links. */
  linked: readonly string[];
  /** Unlink a linked document. The editor closes this dialog and asks first. */
  onUnlink?: (path: string) => void;
  onClose: () => void;
  onApply: (next: string, summary: string) => void;
}) {
  const text = KINDS[kind];
  const titleId = useId();
  useCloseOnEscape(onClose);
  const [stage, setStage] = useState<Stage>("doc");
  const [docs, setDocs] = useState<DocItem[] | null>(null);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [docQuery, setDocQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(linked.length === 1 ? (linked[0] ?? null) : null);
  const [opened, setOpened] = useState<{ path: string; document: LinkedDocument } | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [idQuery, setIdQuery] = useState("");
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<TagTarget[] | null>(null);
  const [targetQuery, setTargetQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  /** Labels start on for a first link, or as the diagram has them. */
  const [labels, setLabels] = useState(() => {
    const parsed = parseDiagram(source);
    const spec = LINKED_KINDS[kind];
    return labelsOnIn(parsed, kind) || parsed[spec.listKey].length === 0;
  });
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    void text
      .list()
      .then((items) => {
        if (!cancelled) setDocs(items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDocs([]);
          setDocsError(err instanceof Error ? err.message : `Could not list ${text.nouns}.`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [text]);

  useEffect(() => {
    let cancelled = false;
    void inspectMermaid(source)
      .then((result) => {
        if (!cancelled) setTargets(tagTargets(result.ok ? readAstFacts(result.diagram) : null));
      })
      .catch(() => {
        if (!cancelled) setTargets([]);
      });
    return () => {
      cancelled = true;
    };
    // The diagram text is read once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ordered = useMemo(() => {
    const wanted = new Set(linked.map(normalizePlanPath));
    const byName = (a: DocItem, b: DocItem) =>
      (a.name || displayName(a.path)).localeCompare(b.name || displayName(b.path), undefined, { sensitivity: "base" }) || a.path.localeCompare(b.path);
    const list = docs ?? [];
    return { linked: list.filter((doc) => wanted.has(doc.path)).sort(byName), other: list.filter((doc) => !wanted.has(doc.path)).sort(byName) };
  }, [docs, linked]);
  const matches = (doc: DocItem) => {
    const needle = docQuery.trim().toLowerCase();
    return !needle || [doc.name, doc.path, ...doc.search].some((value) => value.toLowerCase().includes(needle));
  };
  const shownLinked = ordered.linked.filter(matches);
  const shownOther = ordered.other.filter(matches);
  const choices = useMemo(() => (opened ? text.choices(opened.document) : []), [opened, text]);
  const shownChoices = choices.filter((choice) => choiceMatchesQuery({ key: choice.key, detail: `${choice.id} ${choice.detail}` }, idQuery));
  const targetKind = LINKED_KINDS[kind].target;
  const links = useMemo(() => (targets ?? []).filter((target) => target.kind === targetKind), [targets, targetKind]);
  const shownTargets = links.filter(
    (target) => !targetQuery.trim() || `${target.label} ${target.ref}`.toLowerCase().includes(targetQuery.trim().toLowerCase()),
  );
  const chosenItem = (docs ?? []).find((doc) => doc.path === chosen) ?? null;
  const refs = useMemo(() => links.filter((target) => picked.has(target.ref)).map((target) => target.ref), [links, picked]);
  const ready = stage === "ids" && opened != null && ids.size > 0 && refs.length > 0;
  const docName = chosenItem?.name || (opened ? (opened.document as { name?: string }).name : "") || (opened ? displayName(opened.path) : "");

  const goNext = () => {
    if (!chosen) return;
    setOpenError(null);
    if (opened?.path === chosen) {
      setStage("ids");
      return;
    }
    void text
      .read(chosen)
      .then((document) => {
        setOpened({ path: chosen, document });
        setIds(new Set());
        setIdQuery("");
        setStage("ids");
      })
      .catch((err: unknown) => {
        setOpenError(err instanceof Error ? err.message : `Could not open that ${text.noun}.`);
      });
  };

  const apply = () => {
    if (!ready || !opened) return;
    const chosenIds = choices.filter((choice) => ids.has(choice.key)).map((choice) => choice.id);
    const tagged = addIdTags(source, kind, refs, chosenIds);
    const next = setLabelsInSource(linkDocumentInSource(tagged.source, kind, opened.path), kind, labels);
    const where = refs.length === 1 ? `1 ${text.targetNoun}` : `${refs.length} ${text.targetNouns}`;
    const name = docName || `the ${text.noun}`;
    const summary =
      tagged.added === 0 ? `Linked ${name}. Those ${text.targetNouns} already had these tags.` : `Added ${tagged.added} ${tagged.added === 1 ? "tag" : "tags"} to ${where} from ${name}.`;
    onApply(next, summary);
  };

  const toggle = (set: Set<string>, key: string, update: (next: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    update(next);
  };

  /** A device turned on also picks the node whose label or ID is its name, case ignored. */
  const toggleId = (key: string) => {
    const on = !ids.has(key);
    toggle(ids, key, setIds);
    if (kind !== "rack" || !on) return;
    const name = choices.find((choice) => choice.key === key)?.id.trim().toLowerCase();
    if (!name) return;
    // A node's label reads `Label (id)` when the label differs from the ID.
    const match = links.filter((target) => {
      const label = target.label.trim().toLowerCase();
      return target.ref.toLowerCase() === name || label === name || label === `${name} (${target.ref.toLowerCase()})`;
    });
    if (match.length > 0) setPicked(new Set([...picked, ...match.map((target) => target.ref)]));
  };

  const onDocKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? Math.min(items.length - 1, index + 1)
            : Math.max(0, index - 1);
    const target = items[next];
    target?.focus();
    const path = target?.dataset.path;
    if (path) setChosen(path);
  };

  const docOption = (doc: DocItem, isLinked: boolean) => {
    const folder = parentPath(doc.path);
    const count = `${doc.count} ${doc.count === 1 ? text.idNoun : text.idNouns}`;
    const isChosen = chosen === doc.path;
    return (
      <button
        type="button"
        role="option"
        aria-selected={isChosen}
        tabIndex={isChosen ? 0 : -1}
        data-path={doc.path}
        className={`ipplan-link-plan${isChosen ? " is-chosen" : ""}`}
        onClick={() => setChosen(doc.path)}
        onDoubleClick={() => {
          setChosen(doc.path);
          nextRef.current?.click();
        }}
      >
        <span className="ipplan-link-plan-name">
          {doc.name || doc.path}
          {isLinked ? <span className="ipplan-link-badge">Linked</span> : null}
        </span>
        <span className="ipplan-link-plan-meta">{[folder ? folder : "Library root", count].join(" · ")}</span>
      </button>
    );
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal wide ipplan-link-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={`${kind}-link-dialog`}
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (stage === "doc") goNext();
          else apply();
        }}
      >
        <DialogHeader title={text.title} titleId={titleId} onClose={onClose} />
        <ol className="ipplan-link-steps" aria-label="Steps">
          <li aria-current={stage === "doc" ? "step" : undefined} className={stage === "doc" ? "is-current" : "is-done"}>
            1. Choose a {text.noun}
          </li>
          <li aria-current={stage === "ids" ? "step" : undefined} className={stage === "ids" ? "is-current" : undefined}>
            2. Choose {text.idNouns} and {text.targetNouns}
          </li>
        </ol>
        <div className="modal-scroll">
          {stage === "doc" ? (
            <>
              <p className="dialog-note">
                Pick the {text.noun} this diagram draws from. {text.Nouns} already linked to this diagram are listed first.{" "}
                <DocsLink href={text.docs}>{`Learn about ${text.noun} links`}</DocsLink>
              </p>
              <label>
                Find a {text.noun}
                <input
                  value={docQuery}
                  aria-label={`Find a ${text.noun}`}
                  placeholder={text.findPlaceholder}
                  autoFocus
                  onChange={(event) => setDocQuery(event.target.value)}
                />
              </label>
              {docsError ? <p className="info-error" role="alert">{docsError}</p> : null}
              {docs == null ? <p className="dialog-note">Loading {text.nouns}…</p> : null}
              {docs != null && docs.length === 0 && !docsError ? (
                <p className="dialog-note ipplan-link-empty">
                  No {text.nouns} in this library yet. <Link className="docs-link" to={text.newHref}>{text.startText}</Link>
                </p>
              ) : null}
              {docs != null && docs.length > 0 ? (
                <div className="ipplan-link-plans" role="listbox" aria-label={text.Nouns} onKeyDown={onDocKey}>
                  {shownLinked.length + shownOther.length === 0 ? <p className="dialog-note">No {text.nouns} match.</p> : null}
                  {shownLinked.length > 0 ? <p className="ipplan-link-group">Linked to this diagram</p> : null}
                  {shownLinked.map((doc) => (
                    <div key={doc.path} className="ipplan-link-linked">
                      {docOption(doc, true)}
                      {onUnlink ? (
                        <button type="button" className="btn btn-ghost ipplan-link-unlink" aria-label={`Unlink ${doc.name || doc.path}`} onClick={() => onUnlink(doc.path)}>
                          Unlink
                        </button>
                      ) : null}
                    </div>
                  ))}
                  {shownLinked.length > 0 && shownOther.length > 0 ? <p className="ipplan-link-group">Other {text.nouns} in this library</p> : null}
                  {shownOther.map((doc) => (
                    <div key={doc.path}>{docOption(doc, false)}</div>
                  ))}
                </div>
              ) : null}
              {openError ? <p className="info-error" role="alert">{openError}</p> : null}
            </>
          ) : opened ? (
            <>
              <p className="dialog-note ipplan-link-chosen">
                From <strong>{docName || opened.path}</strong> · <code>{opened.path}</code> ·{" "}
                <Link className="docs-link" to={text.editHref(opened.path)}>{text.openText}</Link>
              </p>
              {choices.length === 0 ? (
                <p className="dialog-note ipplan-link-empty">
                  {text.emptyIds} <Link className="docs-link" to={text.editHref(opened.path)}>{text.openText}</Link>
                </p>
              ) : (
                <>
                  <label>
                    Find a {text.idNoun}
                    <input value={idQuery} aria-label={`Find a ${text.idNoun}`} placeholder={text.idPlaceholder} autoFocus onChange={(event) => setIdQuery(event.target.value)} />
                  </label>
                  <ChoiceList
                    title={text.IdNouns}
                    empty={`No ${text.idNouns} match.`}
                    items={shownChoices.map((choice) => ({ key: choice.key, label: choice.id, detail: choice.detail, mono: true }))}
                    selected={ids}
                    onToggle={toggleId}
                    onAll={(keys) => setIds(new Set([...ids, ...keys]))}
                    onNone={(keys) => setIds(new Set([...ids].filter((key) => !keys.includes(key))))}
                  />
                  <label>
                    Find a {text.targetNoun}
                    <input
                      value={targetQuery}
                      aria-label={`Find a ${text.targetNoun}`}
                      placeholder={targetKind === "link" ? "Link or node label" : "Node label or ID"}
                      onChange={(event) => setTargetQuery(event.target.value)}
                    />
                  </label>
                  <ChoiceList
                    title={`Apply to ${text.targetNouns}`}
                    empty={
                      targets == null
                        ? "Reading the diagram…"
                        : links.length === 0
                          ? `This diagram has no ${text.targetNouns} to tag yet.`
                          : `No ${text.targetNouns} match.`
                    }
                    items={shownTargets.map((target) => ({ key: target.ref, label: target.label, detail: targetKind === "link" ? "Link" : "Node" }))}
                    selected={picked}
                    onToggle={(key) => toggle(picked, key, setPicked)}
                    onAll={(keys) => setPicked(new Set([...picked, ...keys]))}
                    onNone={(keys) => setPicked(new Set([...picked].filter((key) => !keys.includes(key))))}
                  />
                  {text.labelText ? (
                    <fieldset className="ipplan-link-labels">
                      <legend className="visually-hidden">{text.title} labels</legend>
                      <label className="ipplan-link-check">
                        <input type="checkbox" checked={labels} onChange={(event) => setLabels(event.target.checked)} />
                        {text.labelText}
                      </label>
                    </fieldset>
                  ) : null}
                  <p className="dialog-note">{text.note}</p>
                </>
              )}
            </>
          ) : null}
        </div>
        <div className="modal-actions">
          {stage === "ids" ? (
            <button type="button" className="btn btn-ghost ipplan-link-back" onClick={() => setStage("doc")}>
              Back
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {stage === "doc" ? (
            <button ref={nextRef} type="submit" className="btn btn-primary" disabled={!chosen}>
              Next
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!ready}>
              Add tags
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
