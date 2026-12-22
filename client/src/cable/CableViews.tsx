import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Markmap } from "@markmap/view";
import { fitMarkmapInLayout, markmapHostIsReady, markmapPalette } from "../lib/configMapTheme";
import { createMarkmap, isAbortError, mapLook } from "../lib/markmapEngine";
import { openMenuAt } from "../lib/itemMenu";
import { closeLibraryMenu, libraryMenuOpenFor, openLibraryMenu, type LibraryMenuItem } from "../lib/libraryMenu";
import { renderMermaid } from "../lib/mermaidRender";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { CONNECTION_MERMAID_LIMIT, connectionFastSvg, connectionMermaid, hierarchyTree, rackLayout, traceCable, type RackPanel } from "../../../server/src/cableMap/views.ts";

type RackPort = RackPanel["ports"][number];

export function ConnectionView({ doc, theme }: { doc: CableMapDocument; theme: "light" | "dark" }) {
  const fast = doc.runs.length > CONNECTION_MERMAID_LIMIT;
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const source = fast ? "" : connectionMermaid(doc, theme);
  useEffect(() => {
    if (fast) return;
    let dead = false;
    void renderMermaid(source).then(
      (result) => {
        if (!dead) {
          setSvg(result.svg);
          setError("");
        }
      },
      (err: unknown) => {
        if (!dead) setError(err instanceof Error ? err.message : "Could not draw the connection view.");
      },
    );
    return () => {
      dead = true;
    };
  }, [fast, source]);
  if (fast) {
    return (
      <div className="cable-mermaid" role="img" aria-label="Connection view">
        <p className="cable-note">This map has {doc.runs.length} runs, so the connection view is a list. A smaller map is drawn as a diagram.</p>
        <div dangerouslySetInnerHTML={{ __html: connectionFastSvg(doc) }} />
      </div>
    );
  }
  if (error) return <p className="error-banner" role="alert">{error}</p>;
  if (!svg) return <p className="reference-hint">Drawing the connection view…</p>;
  return <div className="cable-mermaid" role="img" aria-label="Connection view" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function TraceView({ doc, query, onQuery }: { doc: CableMapDocument; query: string; onQuery: (value: string) => void }) {
  const result = traceCable(doc, query);
  return (
    <div className="cable-trace">
      <label className="cable-field">
        Cable or port
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Cable ID or port" />
      </label>
      {result.warning ? <p className="cable-note" role="status">{result.warning}</p> : null}
      <ol className="cable-trace-list">
        {result.steps.map((step, index) => (
          <li key={`${step.runId}-${step.role}-${index}`}>
            <span>{step.role}</span>
            <strong>{step.place}</strong>
            <em>{step.detail}</em>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A port with a cable. A click and a right-click open the same menu, because a block this small has no room for ⋮. */
function PortButton({ port, place, items }: { port: RackPort; place: string; items: () => LibraryMenuItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      className="cable-port"
      data-status={port.status || "planned"}
      data-media={port.media}
      title={port.label}
      aria-label={`${place} port ${port.port}, cable ${port.label}`}
      aria-haspopup="menu"
      aria-expanded={open}
      onContextMenu={(event) => {
        if (event.shiftKey && event.button === 2) return;
        openMenuAt(event, port.label, items());
      }}
      onClick={(event) => {
        const button = event.currentTarget;
        if (libraryMenuOpenFor(button)) {
          closeLibraryMenu();
          return;
        }
        openLibraryMenu({ title: port.label, items: items(), at: button, returnFocus: button, onClose: () => setOpen(false) });
        setOpen(true);
      }}
    >
      {port.port}
    </button>
  );
}

export function RackView({
  doc,
  menuFor,
}: {
  doc: CableMapDocument;
  /** The actions for a port's cable. Left out in Present. */
  menuFor?: (runId: string) => LibraryMenuItem[];
}) {
  const panels = rackLayout(doc);
  if (panels.length === 0) return <p className="empty-state">Add panels and ports to see the rack view.</p>;
  return (
    <div className="cable-racks">
      {panels.map((panel) => (
        <section key={panel.key} className="cable-panel" aria-label={[panel.room, panel.rack, panel.panel].filter(Boolean).join(" ")}>
          <h3>{[panel.room, panel.rack, panel.panel].filter(Boolean).join(" · ")}</h3>
          <div className="cable-ports">
            {panel.ports.map((port) =>
              menuFor && port.runId && port.label.trim() ? (
                <PortButton key={`${port.runId}-${port.port}`} port={port} place={panel.panel} items={() => menuFor(port.runId)} />
              ) : (
                <span key={`${port.runId}-${port.port}`} className="cable-port" data-status={port.status || "planned"} data-media={port.media} title={port.label}>
                  {port.port}
                </span>
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

export type HierarchyHandle = {
  /** Fit the tree in the svg, the same way the editor does. */
  fit: () => void;
  /** Multiply the current Markmap scale, pinned at the center. */
  zoomBy: (factor: number) => void;
};

export const HierarchyView = forwardRef<HierarchyHandle, { doc: CableMapDocument; themeKey: string; presenting?: boolean }>(
  function HierarchyView({ doc, themeKey, presenting = false }, ref) {
  const svgRef = useRef<SVGSVGElement>(null);
  const mapRef = useRef<Markmap | null>(null);
  const tree = useMemo(() => hierarchyTree(doc), [doc]);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let dead = false;
    let creating = false;
    const abort = new AbortController();
    const ready = () => (presenting ? svg.clientWidth > 1 && svg.clientHeight > 1 : markmapHostIsReady(svg));
    const fit = (map: Markmap) =>
      // Present rotates the frame with CSS. Fit to the layout size, not the rotated box.
      presenting ? fitMarkmapInLayout({ fit: async () => map.fit() }, svg) : Promise.resolve(map.fit());
    const ensure = () => {
      if (dead || !ready()) return;
      const existing = mapRef.current;
      if (existing) {
        void fit(existing);
        return;
      }
      if (creating) return;
      creating = true;
      void (async () => {
        try {
          const themeRoot = presenting ? svg.closest(".presentation") ?? document.documentElement : document.documentElement;
          const look = mapLook(markmapPalette(presenting ? themeRoot : undefined), themeRoot);
          // An aborted build draws nothing, so it cannot take zoom and pan from the next one.
          const { map } = await createMarkmap(svg, tree, { look, expandLevel: 4, duration: 0, signal: abort.signal });
          mapRef.current = map;
          await fit(map);
        } catch (err) {
          if (!isAbortError(err)) console.error(err);
        } finally {
          creating = false;
        }
      })();
    };
    ensure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => ensure());
    observer?.observe(svg);
    return () => {
      dead = true;
      abort.abort();
      observer?.disconnect();
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, [tree, presenting, themeKey]);
  useImperativeHandle(ref, () => ({
    fit: () => {
      const map = mapRef.current;
      const svg = svgRef.current;
      if (!map || !svg) return;
      if (presenting) void fitMarkmapInLayout({ fit: async () => map.fit() }, svg);
      else map.fit();
    },
    zoomBy: (factor: number) => {
      const map = mapRef.current;
      if (!map || !Number.isFinite(factor) || factor <= 0) return;
      map.zoomBy(factor);
    },
  }));
  return (
    <div className={`cable-hierarchy${presenting ? " is-present" : ""}`}>
      <svg ref={svgRef} role="img" aria-label="Cable hierarchy" />
    </div>
  );
});

