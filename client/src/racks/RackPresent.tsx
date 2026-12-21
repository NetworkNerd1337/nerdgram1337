import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { PRESENTATION_NARROW_QUERY } from "../lib/presentationLayout";
import { currentFullscreen, isInFullscreen, PRESENTATION_ROOT_ID, requestPresentationFullscreen } from "../lib/presentationFullscreen";
import { isFormField, keyEventFrom, presentationAction } from "../lib/presentationKeys";
import { ZOOM_STEP } from "../lib/viewTransform";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import { RackSite } from "./RackSite";
import { RackTableGrid } from "./RackTableGrid";
import { RackElevationView, RackSummaryLine, RackTotalsTable } from "./RackElevationView";
import type { ElevationView } from "./download";

type PresentPart = "elevation" | "site" | "racks" | "devices" | "ports" | "pdus";

const PARTS: { id: PresentPart; label: string }[] = [
  { id: "elevation", label: "Elevation" },
  { id: "site", label: "Site" },
  { id: "racks", label: "Racks" },
  { id: "devices", label: "Devices" },
  { id: "ports", label: "Ports" },
  { id: "pdus", label: "Power" },
];

/**
 * Read-only Present for a rack elevation: the racks as they stand first, then
 * the site and the tables. The same bar and keys as the other tools.
 */
export function RackPresent({
  doc,
  title,
  view,
  onExit,
  hosted = false,
}: {
  doc: RackElevationDocument;
  title: string;
  /** The face, row, and rack the Elevation tab shows. */
  view: ElevationView;
  onExit: () => void;
  /** Shown by the read-only /present page, whose container is the full screen element. */
  hosted?: boolean;
}) {
  const compact = useMediaQuery(PRESENTATION_NARROW_QUERY);
  const [gridScale, setGridScale] = useState(1);
  // In the /present host, full screen may already be on when the document arrives.
  const [nativeFs, setNativeFs] = useState(() => hosted && currentFullscreen() != null);
  const [titleOn, setTitleOn] = useState(true);
  const [part, setPart] = useState<PresentPart>("elevation");
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = presentationAction(keyEventFrom(event), {
        presenting: true,
        available: true,
        formField: isFormField(event.target),
        codeEditor: false,
        atFit: true,
      });
      if (action.type === "ignore" || action.type === "reserved") return;
      event.preventDefault();
      if (action.type === "exit") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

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
      <div ref={stageRef} className="presentation-stage">
        <div className="cable-stage cable-present-grid">
          {titleOn ? <p className="cable-present-heading">{title}</p> : null}
          {titleOn ? <RackSummaryLine doc={doc} /> : null}
          <div ref={gridRef} className="cable-present-grid-scale" style={{ transform: `scale(${gridScale})` }}>
            {part === "elevation" ? (
              <RackElevationView doc={doc} view={view} onView={() => undefined} presenting />
            ) : part === "site" ? (
              <RackSite doc={doc} presenting readOnly onChange={() => undefined} />
            ) : (
              <>
                <RackTableGrid doc={doc} table={part} presenting readOnly onChange={() => undefined} />
                {part === "pdus" ? <RackTotalsTable doc={doc} /> : null}
              </>
            )}
          </div>
        </div>
      </div>
      <div className="presentation-bar is-visible">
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
        {PARTS.filter((item) => item.id !== "ports" || doc.ports.length > 0).map((item) => (
          <button key={item.id} type="button" className="btn" aria-pressed={part === item.id} onClick={() => setPart(item.id)}>
            {item.label}
          </button>
        ))}
        {nativeFs ? null : (
          <button type="button" className="btn" aria-label="Enter full screen" onClick={enterFullscreen}>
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
