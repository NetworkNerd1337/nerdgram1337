import { useEffect, useRef, useState } from "react";
import { useDiagramView } from "../hooks/useDiagramView";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useStageSize } from "../hooks/useStageSize";
import { useViewGestures } from "../hooks/useViewGestures";
import { PRESENTATION_NARROW_QUERY } from "../lib/presentationLayout";
import { currentFullscreen, isInFullscreen, PRESENTATION_ROOT_ID, requestPresentationFullscreen } from "../lib/presentationFullscreen";
import { isFormField, keyEventFrom, presentationAction } from "../lib/presentationKeys";
import { cssTransform, fitModeLabel, ZOOM_STEP } from "../lib/viewTransform";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { CableGrid } from "./CableGrid";
import { ConnectionView, HierarchyView, RackView, TraceView, type HierarchyHandle } from "./CableViews";
import type { CableViewId } from "../lib/cableCommands";
import { spliceScreenSvg, strandsScreenSvg } from "./fiberScreen";
import { viewTitle } from "./titles";

type CableView = CableViewId;

/** Read-only Present. Picture views use the diagram zoom, Fit, and Title controls. */
export function CablePresent({
  doc,
  view,
  title,
  theme,
  traceQuery,
  onTrace,
  fiberId = "",
  onExit,
  hosted = false,
}: {
  doc: CableMapDocument;
  view: CableView;
  title: string;
  theme: "light" | "dark";
  traceQuery: string;
  onTrace: (value: string) => void;
  /** The fiber cable or splice point a fiber tab shows. */
  fiberId?: string;
  onExit: () => void;
  /** Shown by the read-only /present page, whose container is the full screen element. */
  hosted?: boolean;
}) {
  const picture = view !== "grid";
  const hierarchy = view === "hierarchy";
  const compact = useMediaQuery(PRESENTATION_NARROW_QUERY);
  const hierarchyRef = useRef<HierarchyHandle>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [gridScale, setGridScale] = useState(1);
  // In the /present host, full screen may already be on when the document arrives.
  const [nativeFs, setNativeFs] = useState(() => hosted && currentFullscreen() != null);
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const viewport = useStageSize(stageRef);
  const [content, setContent] = useState<{ width: number; height: number } | null>(null);
  const [titleOn, setTitleOn] = useState(true);
  const camera = useDiagramView(picture ? viewport : null, picture ? (hierarchy ? viewport : content) : null);
  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);
  const gestures = useViewGestures({
    stageRef,
    wheelTargetRef: stageRef,
    camera,
    rotate: picture,
  });

  useEffect(() => {
    if (!picture) return;
    const node = innerRef.current;
    if (!node) return;
    const measure = () => {
      const width = Math.max(node.scrollWidth, node.offsetWidth, 1);
      const height = Math.max(node.scrollHeight, node.offsetHeight, 1);
      setContent((current) =>
        current && Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1
          ? current
          : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [picture, view, doc]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = presentationAction(keyEventFrom(event), {
        presenting: true,
        available: true,
        formField: isFormField(event.target),
        codeEditor: false,
        atFit: cameraRef.current.isAtFit(),
      });
      if (action.type === "ignore" || action.type === "reserved") return;
      if (action.type === "suppress" || action.type === "start") {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      const cam = cameraRef.current;
      if (action.type === "exit") onExit();
      else if (!picture) return;
      else if (action.type === "zoom") cam.zoomAtPoint(gestures.focalRef.current, action.factor);
      else if (action.type === "pan") cam.pan(action.dx, action.dy);
      else if (action.type === "rotate") cam.rotate(action.degrees);
      else if (action.type === "reset") cam.reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gestures.focalRef, onExit, picture]);

  const pct = Math.round(camera.view.scale * 100);
  const zoomBy = (factor: number) => {
    camera.zoomAtPoint(gestures.focalRef.current, factor);
  };
  const fitPicture = () => {
    if (hierarchy) {
      hierarchyRef.current?.fit();
      camera.fitPage();
      return;
    }
    camera.cycleFit();
  };
  const rotateBy = (degrees: number) => {
    camera.rotate(degrees);
  };
  const fitGrid = () => {
    const stage = stageRef.current;
    const grid = gridRef.current;
    if (!stage || !grid) {
      setGridScale(1);
      return;
    }
    const unscaled = grid.scrollWidth / Math.max(gridScale, 0.01);
    const available = Math.max(stage.clientWidth - 32, 1);
    const next = Math.min(1, available / Math.max(unscaled, 1));
    setGridScale(Number.isFinite(next) && next > 0 ? next : 1);
  };
  const enterFullscreen = () => {
    void requestPresentationFullscreen({ force: true }).then((ok) => setNativeFs(ok));
  };
  useEffect(() => {
    const sync = () => setNativeFs(isInFullscreen(rootRef.current));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  return (
    <div
      ref={rootRef}
      className={`cable-present presentation${compact ? " is-compact" : ""}`}
      id={hosted ? undefined : PRESENTATION_ROOT_ID}
      role="dialog"
      aria-label="Presentation"
    >
      <div
        ref={stageRef}
        className={`presentation-stage${picture && gestures.panning ? " is-panning" : ""}`}
        onPointerDown={picture ? gestures.onPointerDown : undefined}
        onPointerMove={picture ? gestures.onPointerMove : undefined}
        onPointerUp={picture ? gestures.onPointerUp : undefined}
        onPointerCancel={picture ? gestures.onPointerCancel : undefined}
      >
        {hierarchy ? (
          <div
            className="cable-stage cable-present-hierarchy"
            style={
              viewport
                ? { width: viewport.width, height: viewport.height, transform: cssTransform(camera.view, viewport) }
                : undefined
            }
          >
            <HierarchyView ref={hierarchyRef} doc={doc} themeKey={theme} presenting />
          </div>
        ) : picture ? (
          <div
            ref={innerRef}
            className="presentation-canvas cable-stage"
            style={content ? { transform: cssTransform(camera.view, content) } : undefined}
          >
            {view === "connection" ? <ConnectionView doc={doc} theme={theme} /> : null}
            {view === "trace" ? <TraceView doc={doc} query={traceQuery} onQuery={onTrace} /> : null}
            {view === "racks" ? <RackView doc={doc} /> : null}
            {view === "strands" ? (
              <div className="fiber-picture is-present" role="img" aria-label="Fiber strands" dangerouslySetInnerHTML={{ __html: strandsScreenSvg(doc, fiberId) }} />
            ) : null}
            {view === "splices" ? (
              <div className="fiber-picture is-present" role="img" aria-label="Splice diagram" dangerouslySetInnerHTML={{ __html: spliceScreenSvg(doc, fiberId) }} />
            ) : null}
          </div>
        ) : (
          <div className="cable-stage cable-present-grid">
            {titleOn ? <p className="cable-present-heading">{title}</p> : null}
            <div ref={gridRef} className="cable-present-grid-scale" style={{ transform: `scale(${gridScale})` }}>
              <CableGrid doc={doc} presenting readOnly onChange={() => undefined} />
            </div>
          </div>
        )}
        {picture && titleOn ? <div className="presentation-title">{title}</div> : null}
      </div>
      <div className="presentation-bar is-visible">
        {picture ? (
          <>
            <button type="button" className="btn" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
              −
            </button>
            <span className="presentation-zoom" aria-label={`Zoom ${pct}%`}>
              {pct}%
            </span>
            <button type="button" className="btn" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
              +
            </button>
            {compact ? null : (
              <>
                <button type="button" className="btn" aria-label="Rotate left" onClick={() => rotateBy(-90)}>
                  ↺
                </button>
                <button type="button" className="btn" aria-label="Rotate right" onClick={() => rotateBy(90)}>
                  ↻
                </button>
              </>
            )}
            <button
              type="button"
              className="btn"
              aria-label={fitModeLabel(camera.fitMode)}
              title={`${fitModeLabel(camera.fitMode)}. Click to change how the picture fits.`}
              onClick={fitPicture}
            >
              Fit
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" aria-label="Zoom out" onClick={() => setGridScale((value) => Math.max(0.4, value / ZOOM_STEP))}>
              −
            </button>
            <span className="presentation-zoom" aria-label={`Zoom ${Math.round(gridScale * 100)}%`}>
              {Math.round(gridScale * 100)}%
            </span>
            <button type="button" className="btn" aria-label="Zoom in" onClick={() => setGridScale((value) => Math.min(2, value * ZOOM_STEP))}>
              +
            </button>
            <button type="button" className="btn" aria-label="Fit width" onClick={fitGrid}>
              Fit
            </button>
            <span>{viewTitle(view)}</span>
          </>
        )}
        {nativeFs ? null : (
          <button type="button" className="btn" aria-label="Enter full screen" onClick={enterFullscreen}>
            Full screen
          </button>
        )}
        {compact && picture ? null : (
          <button
            type="button"
            className="btn"
            aria-pressed={titleOn}
            aria-label={titleOn ? "Hide title" : "Show title"}
            onClick={() => setTitleOn((current) => !current)}
          >
            Title
          </button>
        )}
        {compact && picture ? (
          <>
            <button
              type="button"
              className="btn presentation-more-toggle"
              aria-expanded={moreOpen}
              aria-controls="cable-presentation-more"
              onClick={() => setMoreOpen((current) => !current)}
            >
              More
            </button>
            {moreOpen ? (
              <div id="cable-presentation-more" className="presentation-more-menu" role="group" aria-label="More presentation controls">
                <button type="button" className="btn" aria-label="Rotate left" onClick={() => rotateBy(-90)}>
                  ↺ Rotate left
                </button>
                <button type="button" className="btn" aria-label="Rotate right" onClick={() => rotateBy(90)}>
                  ↻ Rotate right
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-pressed={titleOn}
                  aria-label={titleOn ? "Hide title" : "Show title"}
                  onClick={() => setTitleOn((current) => !current)}
                >
                  Title
                </button>
              </div>
            ) : null}
          </>
        ) : null}
        <button type="button" className="btn" aria-label="Exit presentation" onClick={onExit}>
          Exit
        </button>
      </div>
    </div>
  );
}
