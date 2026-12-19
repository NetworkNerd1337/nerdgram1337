import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { PRESENTATION_NARROW_QUERY } from "../lib/presentationLayout";
import { currentFullscreen, isInFullscreen, PRESENTATION_ROOT_ID, requestPresentationFullscreen } from "../lib/presentationFullscreen";
import { isFormField, keyEventFrom, presentationAction } from "../lib/presentationKeys";
import { ZOOM_STEP } from "../lib/viewTransform";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { IpPlanPlanFields } from "./IpPlanPlanFields";
import { IpPlanTableGrid } from "./IpPlanTableGrid";
import { IpPlanOverview, IpPlanSummaryLine, type IpPlanOverviewMode } from "./IpPlanOverview";

type PresentPart = "overview" | "subnets" | "vlans" | "hosts" | "plan";

const PARTS: { id: PresentPart; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "subnets", label: "Subnets" },
  { id: "vlans", label: "VLANs" },
  { id: "hosts", label: "Hosts" },
  { id: "plan", label: "Plan" },
];

/**
 * Read-only Present for an IP and VLAN plan: the overview first, then the
 * tables and the plan fields. The same bar and keys as the other tools.
 */
export function IpPlanPresent({
  doc,
  title,
  overviewMode = "tree",
  onExit,
  hosted = false,
}: {
  doc: IpPlanDocument;
  title: string;
  /** Tree or Map, as the Overview shows it in the editor. */
  overviewMode?: IpPlanOverviewMode;
  onExit: () => void;
  /** Shown by the read-only /present page, whose container is the full screen element. */
  hosted?: boolean;
}) {
  const compact = useMediaQuery(PRESENTATION_NARROW_QUERY);
  const [gridScale, setGridScale] = useState(1);
  // In the /present host, full screen may already be on when the document arrives.
  const [nativeFs, setNativeFs] = useState(() => hosted && currentFullscreen() != null);
  const [titleOn, setTitleOn] = useState(true);
  const [part, setPart] = useState<PresentPart>("overview");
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
          {titleOn ? <IpPlanSummaryLine doc={doc} /> : null}
          <div ref={gridRef} className="cable-present-grid-scale" style={{ transform: `scale(${gridScale})` }}>
            {part === "overview" ? (
              <IpPlanOverview doc={doc} presenting mode={overviewMode} />
            ) : part === "plan" ? (
              <IpPlanPlanFields doc={doc} presenting readOnly onChange={() => undefined} />
            ) : (
              <IpPlanTableGrid doc={doc} table={part} presenting readOnly onChange={() => undefined} />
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
        {PARTS.filter((item) => item.id !== "hosts" || doc.hosts.length > 0).map((item) => (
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
