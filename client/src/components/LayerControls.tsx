import { useEffect, useMemo, useState } from "react";
import {
  choiceId,
  clearLayerTags,
  layerChoices,
  layersLockMessage,
  parseElementTags,
  type ClearKind,
  type LayerChoice,
} from "../../../server/src/diagramLayers.ts";
import { readAstFacts } from "../lib/mermaidFacts";
import { inspectMermaid } from "../lib/mermaidRender";
import { diagramConfigKey, parseDiagram } from "../lib/frontMatter";
import { choiceAvailable, layersPaletteCommand, markLayerPreview, readLayerChoice, shownFor, toggleLayers, writeLayerChoice } from "../lib/layerPreview";
import { registerCommands } from "../lib/commands";
import { DocsLink } from "./DocsLink";

const DOCS = "https://github.com/NetworkNerd1337/nerdgram1337/blob/main/docs/features.md#layered-views";

export function LayerControls({
  source,
  path,
  readOnly,
  previewRef,
  svgMark,
  onSource,
  showToggle = true,
}: {
  source: string;
  path: string;
  readOnly: boolean;
  previewRef: { current: HTMLElement | null };
  svgMark: string;
  onSource: (source: string) => void;
  /** When false, the preview header menu owns the Layers entry. The picker still shows. */
  showToggle?: boolean;
}) {
  const flowchart = diagramConfigKey(parseDiagram(source).body) === "flowchart";
  const layersOn = parseDiagram(source).layers === true;
  const lockMessage = layersOn ? layersLockMessage(source) : null;
  const tags = useMemo(() => parseElementTags(source), [source]);
  const catalog = useMemo(() => layerChoices(tags), [tags]);
  const storedChoice = readLayerChoice(path);
  const [override, setOverride] = useState<{ path: string; choice: LayerChoice } | null>(null);
  const choice = override?.path === path ? override.choice : storedChoice;
  const activeChoice = choiceAvailable(choice, catalog) ? choice : { kind: "all" as const };
  const [pending, setPending] = useState<{ path: string; kind: ClearKind; label: string; removed: number } | null>(null);
  const confirm = pending?.path === path ? pending : null;
  const [vlanText, setVlanText] = useState("");

  useEffect(() => {
    if (!flowchart) return;
    return registerCommands([
      layersPaletteCommand({
        lockMessage,
        readOnly,
        onToggle: () => toggleLayers(source, onSource),
      }),
    ]);
  }, [flowchart, lockMessage, onSource, readOnly, source]);

  useEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    if (!flowchart || !layersOn) {
      root.querySelectorAll(".is-dimmed").forEach((element) => element.classList.remove("is-dimmed"));
      return;
    }
    let cancelled = false;
    void inspectMermaid(source)
      .then((result) => {
        if (cancelled || !result.ok) return;
        const facts = readAstFacts(result.diagram);
        if (!facts) return;
        markLayerPreview(root, facts, shownFor(source, facts, activeChoice));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeChoice, flowchart, layersOn, previewRef, source, svgMark]);

  useEffect(() => {
    if (!layersOn || choiceAvailable(choice, catalog)) return;
    setOverride({ path, choice: { kind: "all" } });
    writeLayerChoice(path, { kind: "all" });
  }, [catalog, choice, layersOn, path]);

  if (!flowchart) return null;

  const select = (next: LayerChoice) => {
    setOverride({ path, choice: next });
    writeLayerChoice(path, next);
  };

  const vlanId = Number(vlanText);
  const vlanKnown = Number.isInteger(vlanId) && catalog.vlans.includes(vlanId);
  const clearKind = clearKindFor(activeChoice);
  const toggle = showToggle ? (
    <button
      type="button"
      className={`btn btn-ghost${layersOn ? " is-active" : ""}`}
      aria-pressed={layersOn}
      aria-disabled={lockMessage ? true : undefined}
      title={lockMessage ?? "Turn layered views on or off for this diagram"}
      disabled={readOnly && !lockMessage}
      onClick={() => {
        if (readOnly || lockMessage) return;
        toggleLayers(source, onSource);
      }}
    >
      Layers
    </button>
  ) : null;
  const picker = layersOn ? (
    <div className="layer-picker" role="group" aria-label="Layer">
      {catalog.tagLines ? (
        <>
          <ViewButton current={activeChoice} choice={{ kind: "all" }} label="All" onSelect={select} />
          <ViewButton current={activeChoice} choice={{ kind: "layer", id: "l1" }} label="L1" enabled={catalog.l1} onSelect={select} />
          <ViewButton current={activeChoice} choice={{ kind: "layer", id: "l2" }} label="L2" enabled={catalog.l2} onSelect={select} />
          <ViewButton current={activeChoice} choice={{ kind: "layer", id: "l3" }} label="L3" enabled={catalog.l3} onSelect={select} />
          <label className="layer-vlan">
            VLAN
            <input
              aria-label="VLAN number"
              inputMode="numeric"
              value={vlanText}
              onChange={(event) => setVlanText(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
            />
          </label>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!vlanKnown}
            title={vlanKnown ? undefined : "Nothing is tagged for that VLAN."}
            onClick={() => {
              if (!vlanKnown) return;
              select({ kind: "vlan", id: vlanId });
            }}
          >
            Show VLAN
          </button>
          {catalog.vrfs.map((name) => (
            <ViewButton key={`vrf:${name}`} current={activeChoice} choice={{ kind: "vrf", name }} label={`VRF ${name}`} enabled onSelect={select} />
          ))}
          {catalog.sites.map((name) => (
            <ViewButton key={`site:${name}`} current={activeChoice} choice={{ kind: "site", name }} label={`Site ${name}`} enabled onSelect={select} />
          ))}
          <button type="button" className="btn btn-ghost" disabled={!clearKind} onClick={() => askClear(path, source, clearKind, setPending)}>
            Clear view
          </button>
          {catalog.free ? (
            <button type="button" className="btn btn-ghost" onClick={() => askClear(path, source, "free", setPending)}>
              Clear free tags
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={() => askClear(path, source, "all", setPending)}>
            Clear all layers
          </button>
        </>
      ) : (
        <>
          <ViewButton current={activeChoice} choice={{ kind: "all" }} label="All" onSelect={select} />
          <p className="layer-hint">
            Tag a node or a link to filter this diagram.{" "}
            <DocsLink href={DOCS}>Learn about layers</DocsLink>
          </p>
        </>
      )}
      {confirm ? (
        <div className="layer-confirm" role="alertdialog" aria-label="Clear layer tags">
          <p>
            Remove {confirm.removed} {confirm.removed === 1 ? "tag" : "tags"} from {confirm.label}?
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSource(clearLayerTags(source, confirm.kind).source);
              if (confirm.kind === "all" || (clearKind && confirm.kind === clearKind)) select({ kind: "all" });
              setPending(null);
            }}
          >
            Remove
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  ) : null;

  if (!showToggle) return picker ? <div className="layer-controls">{picker}</div> : null;

  return (
    <div className="layer-controls">
      {toggle}
      {picker}
    </div>
  );
}

function ViewButton({
  current,
  choice,
  label,
  enabled = true,
  onSelect,
}: {
  current: LayerChoice;
  choice: LayerChoice;
  label: string;
  enabled?: boolean;
  onSelect: (choice: LayerChoice) => void;
}) {
  const active = choiceId(current) === choiceId(choice);
  return (
    <button
      type="button"
      className={`btn btn-ghost${active ? " is-active" : ""}`}
      aria-pressed={active}
      disabled={!enabled}
      title={enabled ? undefined : `Nothing is tagged for ${label}.`}
      onClick={() => {
        if (enabled) onSelect(choice);
      }}
    >
      {label}
    </button>
  );
}

function clearKindFor(choice: LayerChoice): ClearKind | null {
  if (choice.kind === "all") return null;
  if (choice.kind === "layer") return choice.id;
  return choice.kind;
}

function askClear(
  path: string,
  source: string,
  kind: ClearKind | null,
  setPending: (pending: { path: string; kind: ClearKind; label: string; removed: number } | null) => void,
): void {
  if (!kind) return;
  const cleared = clearLayerTags(source, kind);
  setPending({ path, kind, label: kind === "all" ? "every layer except L1" : kindLabel(kind), removed: cleared.removed });
}

function kindLabel(kind: ClearKind): string {
  if (kind === "l1" || kind === "l2" || kind === "l3") return kind.toUpperCase();
  if (kind === "vlan") return "VLAN";
  if (kind === "vrf") return "VRF";
  if (kind === "site") return "site";
  return "free tags";
}
