import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { layersLockMessage } from "../../../server/src/diagramLayers.ts";
import { diagramConfigKey, parseDiagram } from "../lib/frontMatter";
import { toggleLayers } from "../lib/layerPreview";
import { TracePathPanel } from "./TracePathPanel";

/**
 * Items the arrow keys can reach. A `disabled` button cannot take focus, so it is skipped.
 * An `aria-disabled` item, such as Layers under a layers lock, stays reachable so its title explains why.
 */
const FOCUSABLE_ITEM = '[role="menuitem"]:not(:disabled)';

/** Layers, Add from IP plan, Link to diagram, Suggest groups, and Trace path. The same menu pattern as More. */
export function DiagramToolsMenu({
  source,
  path,
  readOnly,
  loaded,
  previewRef,
  svgMark,
  onSource,
  onSuggest,
  onLink,
  onLinks,
  onAddFromPlan,
  onAddFromCableMap,
  onAddFromCircuits,
  onAddFromRacks,
  onWriteLabels,
  writeLabelsReady = true,
  showTopology = false,
  hasTopology = false,
  onTopology,
  onRemoveTopology,
}: {
  source: string;
  path: string;
  readOnly: boolean;
  loaded: boolean;
  previewRef: { current: HTMLElement | null };
  svgMark: string;
  onSource: (source: string) => void;
  onSuggest: () => void;
  onLink: () => void;
  onLinks: () => void;
  /** Opens Add from IP plan. Shown for flowcharts. */
  onAddFromPlan?: () => void;
  /** Opens Add from cable map. Shown for flowcharts. */
  onAddFromCableMap?: () => void;
  /** Opens Add from circuit inventory. Shown for flowcharts. */
  onAddFromCircuits?: () => void;
  /** Opens Add from rack elevation. Shown for flowcharts. */
  onAddFromRacks?: () => void;
  /** Writes the labels the diagram turns on into its text. Shown only while a label setting is on. */
  onWriteLabels?: () => void;
  /** False while a linked document is still loading. */
  writeLabelsReady?: boolean;
  showTopology?: boolean;
  hasTopology?: boolean;
  onTopology?: (view: "3d" | "2d") => void;
  onRemoveTopology?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const flowchart = diagramConfigKey(parseDiagram(source).body) === "flowchart";
  const layersOn = flowchart && parseDiagram(source).layers === true;
  const lockMessage = layersOn ? layersLockMessage(source) : null;

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onEscape, true);
    menuRef.current?.querySelector<HTMLElement>(FOCUSABLE_ITEM)?.focus();
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [open]);

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_ITEM) ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const next =
        event.key === "ArrowDown" ? (index + 1 + items.length) % items.length : (index - 1 + items.length) % items.length;
      items[index < 0 ? 0 : next]?.focus();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const current = document.activeElement;
    if (!(current instanceof HTMLElement) || !menuRef.current?.contains(current)) return;
    event.preventDefault();
    if (current.getAttribute("aria-disabled") === "true" || current.hasAttribute("disabled")) return;
    current.click();
  };

  return (
    <div className="editor-more diagram-tools" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn-ghost${open || traceOpen ? " is-active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        Diagram tools
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          className="editor-more-menu"
          role="menu"
          aria-label="Diagram tools"
          onKeyDown={onMenuKey}
        >
          <MenuGroup title="View" show={flowchart || showTopology}>
            {flowchart ? (
              <button
                type="button"
                role="menuitem"
                className={`editor-more-item${layersOn ? " is-active" : ""}`}
                aria-pressed={layersOn}
                aria-disabled={lockMessage ? true : undefined}
                title={lockMessage ?? "Turn layered views on or off for this diagram"}
                disabled={readOnly && !lockMessage}
                onClick={() => {
                  if (readOnly || lockMessage) return;
                  toggleLayers(source, onSource);
                  close(false);
                }}
              >
                Layers
              </button>
            ) : null}
            {showTopology ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="editor-more-item"
                  data-testid="topology-3d"
                  disabled={!loaded}
                  onClick={() => {
                    if (!loaded) return;
                    close(false);
                    onTopology?.("3d");
                  }}
                >
                  3-D view
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="editor-more-item"
                  data-testid="topology-2d"
                  disabled={!loaded}
                  onClick={() => {
                    if (!loaded) return;
                    close(false);
                    onTopology?.("2d");
                  }}
                >
                  2-D view
                </button>
                {hasTopology ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="editor-more-item"
                    data-testid="topology-remove"
                    disabled={readOnly || !loaded}
                    onClick={() => {
                      if (readOnly || !loaded) return;
                      close(false);
                      onRemoveTopology?.();
                    }}
                  >
                    Remove 3-D/2-D view
                  </button>
                ) : null}
              </>
            ) : null}
          </MenuGroup>
          <MenuGroup title="Linked data" show={flowchart && Boolean(onAddFromPlan || onAddFromCableMap || onAddFromCircuits || onAddFromRacks || onWriteLabels)}>
            {flowchart && onAddFromPlan ? (
              <button
                type="button"
                role="menuitem"
                className="editor-more-item"
                data-testid="add-from-ip-plan"
                disabled={readOnly || !loaded}
                title="Tag nodes and links with VLANs and subnets from an IP and VLAN plan"
                onClick={() => {
                  if (readOnly || !loaded) return;
                  close(false);
                  onAddFromPlan();
                }}
              >
                <span className="lens-dot lens-dot-ip" aria-hidden="true" />
                Add from IP plan
              </button>
            ) : null}
            {flowchart && onAddFromCableMap ? (
              <button
                type="button"
                role="menuitem"
                className="editor-more-item"
                data-testid="add-from-cable-map"
                disabled={readOnly || !loaded}
                title="Tag links with Cable IDs from a cable map"
                onClick={() => {
                  if (readOnly || !loaded) return;
                  close(false);
                  onAddFromCableMap();
                }}
              >
                <span className="lens-dot lens-dot-cable" aria-hidden="true" />
                Add from cable map
              </button>
            ) : null}
            {flowchart && onAddFromCircuits ? (
              <button
                type="button"
                role="menuitem"
                className="editor-more-item"
                data-testid="add-from-circuit-inventory"
                disabled={readOnly || !loaded}
                title="Tag WAN links with circuit IDs from a circuit inventory"
                onClick={() => {
                  if (readOnly || !loaded) return;
                  close(false);
                  onAddFromCircuits();
                }}
              >
                <span className="lens-dot lens-dot-circuit" aria-hidden="true" />
                Add from circuit inventory
              </button>
            ) : null}
            {flowchart && onAddFromRacks ? (
              <button
                type="button"
                role="menuitem"
                className="editor-more-item"
                data-testid="add-from-rack-elevation"
                disabled={readOnly || !loaded}
                title="Tag nodes with device names from a rack elevation"
                onClick={() => {
                  if (readOnly || !loaded) return;
                  close(false);
                  onAddFromRacks();
                }}
              >
                <span className="lens-dot lens-dot-rack" aria-hidden="true" />
                Add from rack elevation
              </button>
            ) : null}
            {flowchart && onWriteLabels ? (
              <button
                type="button"
                role="menuitem"
                className="editor-more-item"
                data-testid="write-labels"
                disabled={readOnly || !loaded || !writeLabelsReady}
                title={
                  writeLabelsReady
                    ? "Write the IP, cable, and circuit labels into the file text, for a file shared outside NerdGram"
                    : "Linked documents are still loading"
                }
                onClick={() => {
                  if (readOnly || !loaded || !writeLabelsReady) return;
                  close(true);
                  onWriteLabels();
                }}
              >
                Write labels into file
              </button>
            ) : null}
          </MenuGroup>
          <MenuGroup title="Navigate" show>
            <button
              type="button"
              role="menuitem"
              className="editor-more-item"
              data-testid="link-to-diagram"
              disabled={readOnly || !loaded}
              onClick={() => {
                if (readOnly || !loaded) return;
                close(false);
                onLink();
              }}
            >
              Link to diagram
            </button>
            <button
              type="button"
              role="menuitem"
              className="editor-more-item"
              data-testid="diagram-links"
              disabled={!loaded}
              onClick={() => {
                if (!loaded) return;
                close(false);
                onLinks();
              }}
            >
              Links
            </button>
            {flowchart ? (
              <button
                type="button"
                role="menuitem"
                className={`editor-more-item${traceOpen ? " is-active" : ""}`}
                aria-pressed={traceOpen}
                onClick={() => {
                  close(false);
                  setTraceOpen((current) => !current);
                }}
              >
                Trace path
              </button>
            ) : null}
          </MenuGroup>
          <MenuGroup title="Assist" show>
            <button
              type="button"
              role="menuitem"
              className="editor-more-item"
              data-testid="suggest-groups"
              disabled={readOnly || !loaded}
              onClick={() => {
                if (readOnly || !loaded) return;
                close(true);
                onSuggest();
              }}
            >
              Suggest groups
            </button>
          </MenuGroup>
        </div>
      ) : null}
      <TracePathPanel
        source={source}
        path={path}
        previewRef={previewRef}
        svgMark={svgMark}
        open={traceOpen}
        onOpenChange={setTraceOpen}
        showButton={false}
      />
    </div>
  );
}

/** A heading and its items. Headings are not menu items, so the arrow keys skip them. */
function MenuGroup({ title, show, children }: { title: string; show: boolean; children: ReactNode }) {
  const id = useId();
  if (!show) return null;
  return (
    <div role="group" aria-labelledby={id} className="editor-more-group">
      <div id={id} role="presentation" className="editor-more-heading">
        {title}
      </div>
      {children}
    </div>
  );
}
