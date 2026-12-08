import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Markmap } from "markmap-view";
import { fitMarkmapInLayout, fitMarkmapWhenReady, giveMarkmapViewport, inlineThemeColors, markmapHostIsReady, markmapPalette } from "../lib/configMapTheme";
import { renderMermaid } from "../lib/mermaidRender";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { CONNECTION_MERMAID_LIMIT, connectionFastSvg, connectionMermaid, hierarchyMarkdown, rackLayout, traceCable } from "../../../server/src/cableMap/views.ts";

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

export function RackView({ doc }: { doc: CableMapDocument }) {
  const panels = rackLayout(doc);
  if (panels.length === 0) return <p className="empty-state">Add panels and ports to see the rack view.</p>;
  return (
    <div className="cable-racks">
      {panels.map((panel) => (
        <section key={panel.key} className="cable-panel" aria-label={[panel.room, panel.rack, panel.panel].filter(Boolean).join(" ")}>
          <h3>{[panel.room, panel.rack, panel.panel].filter(Boolean).join(" · ")}</h3>
          <div className="cable-ports">
            {panel.ports.map((port) => (
              <span key={`${port.runId}-${port.port}`} className="cable-port" data-status={port.status || "planned"} data-media={port.media} title={port.label}>
                {port.port}
              </span>
            ))}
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

function markmapScale(svg: SVGSVGElement): number {
  const transform = svg.querySelector("g")?.getAttribute("transform") ?? "";
  const match = /scale\(\s*([0-9.]+)/.exec(transform);
  const value = match ? Number(match[1]) : 1;
  return Number.isFinite(value) && value > 0 ? value : 1;
}

export const HierarchyView = forwardRef<HierarchyHandle, { doc: CableMapDocument; themeKey: string; presenting?: boolean }>(
  function HierarchyView({ doc, themeKey, presenting = false }, ref) {
  const svgRef = useRef<SVGSVGElement>(null);
  const mapRef = useRef<Markmap | null>(null);
  const markdown = hierarchyMarkdown(doc);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let dead = false;
    let creating = false;
    const ensure = () => {
      const ready = presenting ? svg.clientWidth > 1 && svg.clientHeight > 1 : markmapHostIsReady(svg);
      if (dead || !ready) return;
      const existing = mapRef.current;
      if (existing) {
        void existing.fit();
        return;
      }
      if (creating) return;
      creating = true;
      void (async () => {
        try {
          const { Transformer } = await import("markmap-lib/no-plugins");
          const { Markmap } = await import("markmap-view");
          const host = svgRef.current;
          if (dead || !host || mapRef.current) {
            creating = false;
            return;
          }
          const hostReady = presenting ? host.clientWidth > 1 && host.clientHeight > 1 : markmapHostIsReady(host);
          if (!hostReady) {
            creating = false;
            return;
          }
          const { root } = new Transformer([]).transform(markdown);
          const themeRoot = presenting ? host.closest(".presentation") ?? document.documentElement : document.documentElement;
          const palette = markmapPalette(presenting ? themeRoot : undefined);
          if (presenting) {
            const width = host.clientWidth;
            const height = host.clientHeight;
            if (width > 1 && height > 1) {
              host.setAttribute("width", String(Math.round(width)));
              host.setAttribute("height", String(Math.round(height)));
            }
          } else {
            giveMarkmapViewport(host);
          }
          const map = Markmap.create(host, {
            autoFit: false,
            initialExpandLevel: 4,
            duration: 0,
            embedGlobalCSS: false,
            color: (item) => palette[(item.state?.depth ?? 0) % palette.length] ?? palette[0] ?? "#2f6f8f",
            style: () =>
              inlineThemeColors(
                ".cable-hierarchy .markmap-node text, .cable-hierarchy .markmap-foreign { fill: var(--ink); color: var(--ink); font-family: var(--font-sans); } .cable-hierarchy .markmap-link { stroke: var(--line); }",
                themeRoot,
              ),
          }, root);
          const fit = map.fit.bind(map);
          map.fit = (maxScale?: number) =>
            presenting
              ? fitMarkmapInLayout({ fit: () => fit(maxScale) }, host)
              : fitMarkmapWhenReady({ fit: () => fit(maxScale) }, host);
          mapRef.current = map;
          creating = false;
        } catch (err) {
          creating = false;
          console.error(err);
        }
      })();
    };
    ensure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => ensure());
    observer?.observe(svg);
    return () => {
      dead = true;
      observer?.disconnect();
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, [markdown, presenting, themeKey]);
  useImperativeHandle(ref, () => ({
    fit: () => {
      const map = mapRef.current;
      const svg = svgRef.current;
      if (!map || !svg) return;
      void map.fit();
    },
    zoomBy: (factor: number) => {
      const map = mapRef.current;
      const svg = svgRef.current;
      if (!map || !svg || !Number.isFinite(factor) || factor <= 0) return;
      void map.rescale(markmapScale(svg) * factor);
    },
  }));
  return (
    <div className={`cable-hierarchy${presenting ? " is-present" : ""}`}>
      <svg ref={svgRef} role="img" aria-label="Cable hierarchy" />
    </div>
  );
});

