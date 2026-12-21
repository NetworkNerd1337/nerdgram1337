import { useEffect, useRef, useState } from "react";
import type { Markmap } from "@markmap/view";
import { fitMarkmapWhenReady, markmapPalette } from "../lib/configMapTheme";
import { createMarkmap, isAbortError, mapLook, nodeIdAt, watchUserView, type MapItem, type UserView } from "../lib/markmapEngine";
import { currentFullscreen, isInFullscreen, PRESENTATION_ROOT_ID, requestPresentationFullscreen } from "../lib/presentationFullscreen";
import { ZOOM_STEP } from "../lib/viewTransform";

export type ConfigMapHandle = {
  fit: () => void;
  zoom: (factor: number) => void;
  /** A standalone SVG of the map as shown, with its colors written in. */
  svg: () => string;
  /** Ids of the branches the user closed, so Present opens the same tree. */
  foldedIds: () => string[];
  expandAll: () => void;
  collapseAll: () => void;
};

type Built = { tree: MapItem; expandLevel: number; folds: string[] };

/**
 * The interactive Markmap of a configuration. The wheel zooms and a drag pans inside the
 * map box, not the page. A resize refits it until the user zooms, pans, or opens a branch.
 */
export function ConfigMap({
  tree,
  expandLevel,
  themeKey,
  onSelect,
  handleRef,
  foldedIds,
  presenting = false,
}: {
  tree: MapItem;
  expandLevel: number;
  themeKey: string;
  onSelect: (id: string) => void;
  handleRef: { current: ConfigMapHandle | null };
  /** Branches to show closed in place of `expandLevel`, on the first build only. */
  foldedIds?: string[];
  presenting?: boolean;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const mapRef = useRef<Markmap | null>(null);
  const firstFolds = useRef(foldedIds);
  // A rebuild for the same tree and level, such as an Appearance change, keeps the user's branches.
  const builtRef = useRef<Built | null>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const abort = new AbortController();
    let map: Markmap | null = null;
    let view: UserView | null = null;
    let observer: ResizeObserver | null = null;
    const last = builtRef.current;
    const folds = last && last.tree === tree && last.expandLevel === expandLevel ? last.folds : firstFolds.current;
    firstFolds.current = undefined;
    void (async () => {
      try {
        // Present has its own palette in light Appearance. Read the colors where the map is shown.
        const themeRoot = presenting ? (svg.closest(".presentation") ?? undefined) : undefined;
        const created = await createMarkmap(svg, tree, {
          look: mapLook(markmapPalette(themeRoot), themeRoot),
          expandLevel,
          foldedIds: folds,
          signal: abort.signal,
        });
        const live = created.map;
        map = live;
        mapRef.current = live;
        const watched = watchUserView(live);
        view = watched;
        const fit = () => {
          watched.settle();
          void fitMarkmapWhenReady({ fit: async () => live.fit() }, svg);
        };
        fit();
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(() => {
            if (!abort.signal.aborted && !watched.moved()) fit();
          });
          observer.observe(svg);
        }
        handleRef.current = {
          // The Fit button always fits. Markmap waits for a size itself when the box has none.
          fit: () => {
            watched.settle();
            live.fit();
          },
          zoom: (factor) => {
            watched.mark();
            live.zoomBy(factor);
          },
          svg: () => created.engine.toSvg(live),
          foldedIds: () => [...live.foldedIds],
          expandAll: () => live.expandAll(),
          collapseAll: () => live.foldAll(),
        };
      } catch (error) {
        if (!isAbortError(error)) console.error(error);
      }
    })();
    return () => {
      abort.abort();
      observer?.disconnect();
      view?.stop();
      if (map) {
        builtRef.current = { tree, expandLevel, folds: [...map.foldedIds] };
        map.destroy();
      }
      if (mapRef.current === map) mapRef.current = null;
      handleRef.current = null;
    };
  }, [expandLevel, handleRef, presenting, tree, themeKey]);

  return (
    <div className={presenting ? "config-map is-present" : "config-map"}>
      <svg
        ref={svgRef}
        className="config-map-svg"
        role="img"
        aria-label="Configuration map"
        onClick={(event) => {
          const map = mapRef.current;
          if (!map) return;
          const id = nodeIdAt(map, event.clientX, event.clientY);
          if (id) onSelect(id);
        }}
      />
    </div>
  );
}

/**
 * Present for the Config explorer: the map fills the screen and stays interactive.
 * Exit, Esc, or leaving full screen returns to the page.
 */
export function ConfigPresent({
  tree,
  title,
  expandLevel,
  foldedIds,
  themeKey,
  onSelect,
  onExit,
}: {
  tree: MapItem;
  title: string;
  expandLevel: number;
  foldedIds: string[];
  themeKey: string;
  onSelect: (id: string) => void;
  onExit: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ConfigMapHandle | null>(null);
  const [titleOn, setTitleOn] = useState(true);
  const [nativeFs, setNativeFs] = useState(() => currentFullscreen() != null);
  const exitRef = useRef(onExit);
  useEffect(() => {
    exitRef.current = onExit;
  }, [onExit]);

  useEffect(() => {
    document.body.dataset.presenting = "true";
    const root = rootRef.current;
    let engaged = isInFullscreen(root);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      exitRef.current();
    };
    const onFullscreen = () => {
      const active = isInFullscreen(root);
      setNativeFs(active);
      if (active) {
        engaged = true;
        return;
      }
      // Esc in full screen goes to the browser, which leaves full screen. Leave Present with it.
      if (engaged) exitRef.current();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("webkitfullscreenchange", onFullscreen);
    return () => {
      delete document.body.dataset.presenting;
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("webkitfullscreenchange", onFullscreen);
      if (currentFullscreen()) void document.exitFullscreen?.().catch(() => undefined);
    };
  }, []);

  return (
    <div ref={rootRef} className="config-present presentation" id={PRESENTATION_ROOT_ID} role="dialog" aria-label="Presentation">
      <div className="presentation-stage config-present-stage">
        <ConfigMap
          tree={tree}
          expandLevel={expandLevel}
          foldedIds={foldedIds}
          themeKey={themeKey}
          onSelect={onSelect}
          handleRef={handleRef}
          presenting
        />
        {titleOn ? <div className="presentation-title">{title}</div> : null}
      </div>
      <div className="presentation-bar is-visible" role="toolbar" aria-label="Presentation controls">
        <button type="button" className="btn" aria-label="Zoom out" onClick={() => handleRef.current?.zoom(1 / ZOOM_STEP)}>
          −
        </button>
        <button type="button" className="btn" aria-label="Zoom in" onClick={() => handleRef.current?.zoom(ZOOM_STEP)}>
          +
        </button>
        <button type="button" className="btn" aria-label="Fit map" onClick={() => handleRef.current?.fit()}>
          Fit
        </button>
        <button type="button" className="btn" onClick={() => handleRef.current?.expandAll()}>
          Expand all
        </button>
        <button type="button" className="btn" onClick={() => handleRef.current?.collapseAll()}>
          Collapse all
        </button>
        {nativeFs ? null : (
          <button
            type="button"
            className="btn"
            aria-label="Enter full screen"
            onClick={() => void requestPresentationFullscreen({ force: true }).then((ok) => setNativeFs(ok))}
          >
            Full screen
          </button>
        )}
        <button
          type="button"
          className="btn"
          aria-pressed={titleOn}
          aria-label={titleOn ? "Hide title" : "Show title"}
          onClick={() => setTitleOn((current) => !current)}
        >
          Title
        </button>
        <button type="button" className="btn" aria-label="Exit presentation" onClick={onExit}>
          Exit
        </button>
      </div>
    </div>
  );
}
