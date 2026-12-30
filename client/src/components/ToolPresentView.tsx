import { useCallback, useEffect, useRef, useState } from "react";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import type { SiteDocument } from "../../../server/src/sites/model.ts";
import type { RunbookDocument } from "../../../server/src/runbooks/model.ts";
import { api } from "../api";
import { CablePresent } from "../cable/CablePresent";
import { CircuitPresent } from "../circuits/CircuitPresent";
import { useAppearance } from "../hooks/useAppearance";
import { usePageTitle } from "../hooks/usePageTitle";
import { IpPlanPresent } from "../ipplans/IpPlanPresent";
import { readOverviewMode } from "../ipplans/overviewMode";
import { presentTitle } from "../lib/pageTitle";
import { displayName } from "../lib/paths";
import {
  PRESENTATION_ROOT_ID,
  currentFullscreen,
  exitPresentationFullscreen,
  requestPresentationFullscreen,
} from "../lib/presentationFullscreen";
import type { ToolPresentKind } from "../lib/toolPresent";
import { DEFAULT_ELEVATION_VIEW } from "../racks/download";
import { RackPresent } from "../racks/RackPresent";
import { RunbookPresent } from "../runbooks/RunbookPresent";
import { SitePresent } from "../sites/SitePresent";

type ToolDocument =
  | { kind: "cable"; doc: CableMapDocument }
  | { kind: "circuits"; doc: CircuitInventoryDocument }
  | { kind: "runbook"; doc: RunbookDocument }
  | { kind: "racks"; doc: RackElevationDocument }
  | { kind: "ipplan"; doc: IpPlanDocument }
  | { kind: "site"; doc: SiteDocument };

/** Read a tool document through its existing read route. Nothing is locked or written. */
async function loadToolDocument(kind: ToolPresentKind, path: string): Promise<ToolDocument> {
  switch (kind) {
    case "cable":
      return { kind, doc: (await api.readCableMap(path)).document };
    case "circuits":
      return { kind, doc: (await api.readCircuitInventory(path)).document };
    case "runbook":
      return { kind, doc: (await api.readRunbook(path)).document };
    case "racks":
      return { kind, doc: (await api.readRackElevation(path)).document };
    case "ipplan":
      return { kind, doc: (await api.readIpPlan(path)).document };
    case "site":
      return { kind, doc: (await api.readSite(path)).document };
  }
}

/**
 * Read-only Present for a cable map, circuit inventory, change runbook, rack elevation,
 * IP and VLAN plan, or site package at `/present/<path>`, as diagrams have. The container mounts on the click
 * that opened it, so the browser can enter full screen, and stays the full screen element
 * when the document arrives. Exit, Esc, or leaving full screen calls `onExit`.
 */
export function ToolPresentView({ kind, path, onExit }: { kind: ToolPresentKind; path: string; onExit: () => void }) {
  const { resolved } = useAppearance();
  const title = displayName(path);
  const [loaded, setLoaded] = useState<{ path: string; value: ToolDocument } | null>(null);
  const [failed, setFailed] = useState<{ path: string; message: string } | null>(null);
  const [traceQuery, setTraceQuery] = useState("");
  const hostRef = useRef<HTMLDivElement>(null);
  const engaged = useRef(false);
  const left = useRef(false);
  const onExitRef = useRef(onExit);
  useEffect(() => {
    onExitRef.current = onExit;
  }, [onExit]);

  usePageTitle(presentTitle(title));

  const finish = useCallback(() => {
    if (left.current) return;
    left.current = true;
    engaged.current = false;
    void exitPresentationFullscreen();
    onExitRef.current();
  }, []);

  useEffect(() => {
    document.body.dataset.presenting = "true";
    return () => {
      delete document.body.dataset.presenting;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    const onChange = () => {
      if (cancelled) return;
      if (currentFullscreen() === host) {
        engaged.current = true;
        return;
      }
      // Leaving the browser's full screen, such as with its own Esc, leaves Present too.
      if (engaged.current && host.isConnected) finish();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    void requestPresentationFullscreen().then((ok) => {
      if (!cancelled && ok && currentFullscreen() === host) engaged.current = true;
    });
    return () => {
      cancelled = true;
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, [finish]);

  useEffect(() => {
    let cancelled = false;
    void loadToolDocument(kind, path)
      .then((value) => {
        if (!cancelled) setLoaded({ path, value });
      })
      .catch((err: unknown) => {
        if (!cancelled) setFailed({ path, message: err instanceof Error ? err.message : "Could not open this document" });
      });
    return () => {
      cancelled = true;
    };
  }, [kind, path]);

  const current = loaded?.path === path && loaded.value.kind === kind ? loaded.value : null;
  const error = failed?.path === path ? failed.message : null;

  // Until the document arrives, Esc still leaves. The tool's own view handles keys after that.
  useEffect(() => {
    if (current) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, finish]);

  return (
    <div ref={hostRef} id={PRESENTATION_ROOT_ID} className="tool-present-host" data-kind={kind}>
      {current?.kind === "cable" ? (
        <CablePresent
          hosted
          doc={current.doc}
          view="grid"
          title={title}
          theme={resolved}
          traceQuery={traceQuery}
          onTrace={setTraceQuery}
          onExit={finish}
        />
      ) : current?.kind === "circuits" ? (
        <CircuitPresent hosted doc={current.doc} title={title} onExit={finish} />
      ) : current?.kind === "runbook" ? (
        <RunbookPresent hosted doc={current.doc} title={title} onExit={finish} />
      ) : current?.kind === "racks" ? (
        <RackPresent hosted doc={current.doc} title={title} view={DEFAULT_ELEVATION_VIEW} onExit={finish} />
      ) : current?.kind === "ipplan" ? (
        <IpPlanPresent hosted doc={current.doc} title={title} overviewMode={readOverviewMode()} onExit={finish} />
      ) : current?.kind === "site" ? (
        <SitePresent hosted doc={current.doc} path={path} title={title} onExit={finish} />
      ) : (
        <div className="cable-present presentation" role="dialog" aria-label="Presentation">
          <div className="tool-present-status">
            {error ? (
              <p role="alert">
                Could not open {title}. {error}
              </p>
            ) : (
              <p role="status">Opening {title}…</p>
            )}
          </div>
          <div className="presentation-bar is-visible">
            <button type="button" className="btn" aria-label="Exit presentation" onClick={finish}>
              Exit
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
