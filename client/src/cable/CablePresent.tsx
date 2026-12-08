import { useEffect, useRef, useState } from "react";
import { useDiagramView } from "../hooks/useDiagramView";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useStageSize } from "../hooks/useStageSize";
import { useViewGestures } from "../hooks/useViewGestures";
import { PRESENTATION_NARROW_QUERY } from "../lib/presentationLayout";
import { isFormField, keyEventFrom, presentationAction } from "../lib/presentationKeys";
import { cssTransform, fitModeLabel, ZOOM_STEP } from "../lib/viewTransform";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { CableGrid } from "./CableGrid";
import { ConnectionView, HierarchyView, RackView, TraceView, type HierarchyHandle } from "./CableViews";
import { presentPictureTheme, viewTitle } from "./titles";

type CableView = "grid" | "connection" | "trace" | "racks" | "hierarchy";

/** Read-only Present. Picture views use the diagram zoom, Fit, and Title controls. */
export function CablePresent({
  doc,
  view,
  title,
  theme,
  traceQuery,
  onTrace,
  onExit,
}: {
  doc: CableMapDocument;
  view: CableView;
  title: string;
  theme: "light" | "dark";
  traceQuery: string;
  onTrace: (value: string) => void;
  onExit: () => void;
}) {
  const picture = view !== "grid";
  const hierarchy = view === "hierarchy";
  const compact = useMediaQuery(PRESENTATION_NARROW_QUERY);
  const hierarchyRef = useRef<HierarchyHandle>(null);
  const [treeZoom, setTreeZoom] = useState(1);
  const [moreOpen, setMoreOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const viewport = useStageSize(stageRef);
  const [content, setContent] = useState<{ width: number; height: number } | null>(null);
  const [titleOn, setTitleOn] = useState(true);
  const camera = useDiagramView(picture && !hierarchy ? viewport : null, picture && !hierarchy ? content : null);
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
      else if (hierarchy) {
        if (action.type === "zoom") {
          hierarchyRef.current?.zoomBy(action.factor);
          setTreeZoom((value) => value * action.factor);
        } else if (action.type === "reset") {
          hierarchyRef.current?.fit();
          setTreeZoom(1);
        }
        return;
      }
      else if (action.type === "zoom") cam.zoomAtPoint(gestures.focalRef.current, action.factor);
      else if (action.type === "pan") cam.pan(action.dx, action.dy);
      else if (action.type === "rotate") cam.rotate(action.degrees);
      else if (action.type === "reset") cam.reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gestures.focalRef, hierarchy, onExit, picture]);

  const pct = Math.round((hierarchy ? treeZoom : camera.view.scale) * 100);
  const zoomBy = (factor: number) => {
    if (hierarchy) {
      hierarchyRef.current?.zoomBy(factor);
      setTreeZoom((value) => value * factor);
      return;
    }
    camera.zoomAtPoint(gestures.focalRef.current, factor);
  };
  const fitPicture = () => {
    if (hierarchy) {
      hierarchyRef.current?.fit();
      setTreeZoom(1);
      return;
    }
    camera.cycleFit();
  };

  return (
    <div className={`cable-present presentation${compact ? " is-compact" : ""}`} id="presentation-root" role="dialog" aria-label="Presentation">
      <div
        ref={stageRef}
        className={`presentation-stage${picture && gestures.panning ? " is-panning" : ""}`}
        onPointerDown={picture ? gestures.onPointerDown : undefined}
        onPointerMove={picture ? gestures.onPointerMove : undefined}
        onPointerUp={picture ? gestures.onPointerUp : undefined}
        onPointerCancel={picture ? gestures.onPointerCancel : undefined}
      >
        {hierarchy ? (
          <div className="cable-stage cable-present-hierarchy">
            <HierarchyView ref={hierarchyRef} doc={doc} themeKey={presentPictureTheme(theme)} presenting />
          </div>
        ) : picture ? (
          <div
            ref={innerRef}
            className="presentation-canvas cable-stage"
            style={content ? { transform: cssTransform(camera.view, content) } : undefined}
          >
            {view === "connection" ? <ConnectionView doc={doc} theme={presentPictureTheme(theme)} /> : null}
            {view === "trace" ? <TraceView doc={doc} query={traceQuery} onQuery={onTrace} /> : null}
            {view === "racks" ? <RackView doc={doc} /> : null}
          </div>
        ) : (
          <div className="cable-stage">
            {titleOn ? <p className="cable-present-heading">{title}</p> : null}
            <CableGrid doc={doc} presenting readOnly onChange={() => undefined} />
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
                <button type="button" className="btn" aria-label="Rotate left" onClick={() => camera.rotate(-90)}>
                  ↺
                </button>
                <button type="button" className="btn" aria-label="Rotate right" onClick={() => camera.rotate(90)}>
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
          <span>{viewTitle(view)}</span>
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
                <button type="button" className="btn" aria-label="Rotate left" onClick={() => camera.rotate(-90)}>
                  ↺ Rotate left
                </button>
                <button type="button" className="btn" aria-label="Rotate right" onClick={() => camera.rotate(90)}>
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
