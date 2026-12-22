import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { EditorDivider } from "../components/EditorDivider";
import { HeaderActions } from "../components/HeaderActions";
import { usePageTitle } from "../hooks/usePageTitle";
import { useTopologySplit } from "../hooks/useTopologySplit";
import { pageTitle } from "../lib/pageTitle";
import { displayName } from "../lib/paths";
import { TOPOLOGY_STEP } from "../lib/topologySplit";
import { boundsOf, layoutBoundsSane, layoutTopology } from "../topology/layout";
import {
  FLAT_LABEL_FONT,
  flatLabelCard,
  labelText,
  leaderSegment,
  placeLabels,
  mergeGlyphOverrun,
  widenFlatLabels,
  readShortNamesRaw,
  shortNamesFromStorage,
  writeShortNames,
  NODE_MARK_RADIUS,
} from "../topology/labels";
import { DeviceMark, DeviceMarkDefs, DeviceSwatch } from "../topology/DeviceMark";
import { curvePoints, deviceRole, deviceShape, ROLE_COLOR_VAR, ROLE_LABEL, ROLE_ORDER, TOPO_CARD_VAR, TOPO_CARD_INK_VAR, TOPO_LINK_VAR, usedThemeColor, type DeviceRole, type DeviceShape } from "../topology/look";
import type { SceneHandle } from "../topology/scene";
import { clampZoom, drawingBufferSize, wheelPan, wheelZooms } from "../topology/viewport";
import { editorHref, returnToEditor, type OpenerTab } from "../lib/topologyReturn";
import { LensRow } from "../components/LensRow";
import { useLens } from "../hooks/useLens";
import { useLayerChoice } from "../hooks/useLayerChoice";
import { lensById, type LensId } from "../lib/lenses";
import { topologyDim, topologyLensChoice, topologyLensSource, topologyTags } from "../lib/topologyLens";
import { viewGroups } from "../lib/viewPicker";
import { useLinkedDocuments } from "../hooks/useLinkedDocuments";
import { useOpenHref } from "../hooks/useOpenHref";
import { linkedDocumentItems } from "../lib/drawingMenu";
import { parseDiagram } from "../lib/frontMatter";
import { readyPathDocuments } from "../lib/inspector";
import { openLibraryMenu } from "../lib/libraryMenu";

type Device = {
  id: string;
  name: string;
  platform: string;
  capability: string;
  capabilityClass: string;
  managementIp: string;
  software: string;
  source: boolean;
  unknown?: boolean;
};
type LinkEdge = {
  id: string;
  localDevice: string;
  localPort: string;
  remoteDevice: string;
  remotePort: string;
  mtu: string;
  note?: string;
};

function themeColor(name: string): string {
  return usedThemeColor(name) || "currentColor";
}

function roleOf(device: Device): DeviceRole {
  return deviceRole(device.capabilityClass, device.capability, device.platform);
}

function shapeOf(device: Device): DeviceShape {
  return deviceShape(roleOf(device), device.id, device.capability);
}

function nodeColor(device: Device): string {
  if (device.unknown) return themeColor("--bg-muted");
  return themeColor(ROLE_COLOR_VAR[roleOf(device)]);
}

export function TopologyPage() {
  const params = useParams();
  const navigate = useNavigate();
  const diagramPath = decodeURIComponent(params["*"] || "");
  const [warning, setWarning] = useState("");
  const [summary, setSummary] = useState("");
  const [traceHops, setTraceHops] = useState<string[]>([]);
  const [traceOn, setTraceOn] = useState(false);
  const [kind, setKind] = useState("");
  const [ouiNote, setOuiNote] = useState("");
  const [ouiStatus, setOuiStatus] = useState<{ source: "snapshot" | "cache" | "missing"; generatedAt: string; counts: Record<string, number>; status?: string } | null>(null);
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [devices, setDevices] = useState<Device[]>([]);
  const [links, setLinks] = useState<LinkEdge[]>([]);
  const [selected, setSelected] = useState("");
  const [themeEpoch, setThemeEpoch] = useState(0);
  const [labels, setLabels] = useState(true);
  const [shortChoice, setShortChoice] = useState<"short" | "full" | null>(() => {
    try {
      return readShortNamesRaw(localStorage);
    } catch {
      return null;
    }
  });
  const [ports, setPorts] = useState(false);
  const [pulses, setPulses] = useState(true);
  const [presenting, setPresenting] = useState(false);
  const [rotate, setRotate] = useState(false);
  const neighborCount = devices.filter((device) => !device.source).length;
  const shortNames = shortNamesFromStorage(shortChoice, neighborCount);
  const setShortNames = (short: boolean) => {
    setShortChoice(short ? "short" : "full");
    try {
      writeShortNames(localStorage, short);
    } catch {
      // The choice still applies for this view when storage is blocked.
    }
  };
  const [error, setError] = useState("");
  const [renderError, setRenderError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [fitToken, setFitToken] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const traceRef = useRef({ on: false, hops: [] as string[] });
  traceRef.current = { on: traceOn, hops: traceHops };
  const fittedRef = useRef(false);
  const split = useTopologySplit(bodyRef);
  usePageTitle(pageTitle(displayName(diagramPath) || "Topology"));
  // Lenses: the diagram's tag lines pick what to dim. The lens and view are the ones
  // stored for this diagram in this browser, so the editor and this view agree.
  const [diagramSource, setDiagramSource] = useState("");
  const [storedLens, setLens] = useLens(diagramPath);
  const [storedChoice, setChoice] = useLayerChoice(diagramPath);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void api
        .readFile(diagramPath)
        .then((file) => {
          if (!cancelled) setDiagramSource((current) => (current === file.content ? current : file.content));
        })
        .catch(() => {
          // Without the diagram text the view shows everything and no lens row.
        });
    };
    load();
    // Tags edited in the editor tab show up when this tab is looked at again.
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", load);
    };
  }, [diagramPath]);

  useEffect(() => {
    let cancelled = false;
    void api
      .topology(diagramPath)
      .then((result) => {
        if (cancelled) return;
        setDevices(result.model?.devices ?? []);
        setLinks(result.model?.links ?? []);
        setSummary(result.model?.summary ?? "");
        setKind(result.model?.kind ?? "");
        setView(result.view);
        setWarning(result.warning || "");
        setSelected("");
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open the topology view.");
      });
    return () => {
      cancelled = true;
    };
  }, [diagramPath]);

  useEffect(() => {
    if (kind !== "ports") return;
    let cancelled = false;
    const load = () => {
      void api
        .ouiStatus()
        .then((status) => {
          if (!cancelled) setOuiStatus(status);
        })
        .catch(() => {
          if (!cancelled) setOuiStatus(null);
        });
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [kind]);

  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem("nerdgram.tracePath");
        const parsed = raw ? (JSON.parse(raw) as { path?: string; hops?: unknown }) : null;
        const hops = parsed?.path === diagramPath && Array.isArray(parsed.hops) ? parsed.hops.filter((hop): hop is string => typeof hop === "string") : [];
        setTraceHops(hops);
        if (hops.length === 0) setTraceOn(false);
      } catch {
        setTraceHops([]);
        setTraceOn(false);
      }
    };
    read();
    window.addEventListener("storage", read);
    const timer = window.setInterval(read, 1000);
    return () => {
      window.removeEventListener("storage", read);
      window.clearInterval(timer);
    };
  }, [diagramPath]);

  useEffect(() => {
    sceneRef.current?.setHighlight?.(traceOn ? traceHops : []);
  }, [traceOn, traceHops, view, devices]);

  const webgl = useMemo(() => {
    try {
      return Boolean(document.createElement("canvas").getContext("webgl"));
    } catch {
      return false;
    }
  }, []);

  const webglMissing = view === "3d" && !webgl;

  const lensSource = useMemo(() => topologyLensSource(diagramSource), [diagramSource]);
  const { lens, choice: lensChoice } = topologyLensChoice(lensSource, storedLens, storedChoice);
  const lensKey = `${lens}\0${JSON.stringify(lensChoice)}`;
  const dimmed = useMemo(
    () => topologyDim(diagramSource, lensChoice, devices, links),
    // lensKey stands for lensChoice, which is a fresh object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [diagramSource, lensKey, devices, links],
  );
  const dimmedRef = useRef(dimmed);
  const viewOptions = useMemo(() => viewGroups(lensSource.tags, lensSource.catalog), [lensSource]);
  const chooseLens = (id: LensId) => {
    setLens(id);
    setChoice(lensById(id).view);
  };
  const shownCount = devices.length - dimmed.devices.size;
  const lensHint = dimmed.devices.size === 0 && dimmed.links.size === 0 ? "Every device" : `${shownCount} of ${devices.length} ${devices.length === 1 ? "device" : "devices"}`;

  const positions = useMemo(() => layoutTopology(devices, links), [devices, links]);
  const flat = useMemo(() => {
    const points = [...positions.values()].map((point) => ({ x: point.x, y: point.z, z: 0 }));
    return boundsOf(points);
  }, [positions]);
  const layoutProblem = useMemo(() => {
    if (devices.length === 0) return "";
    for (const point of positions.values()) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) return "The layout did not stay finite.";
    }
    const bounds = boundsOf(positions.values());
    if (!layoutBoundsSane(bounds, devices.length)) {
      return Number.isFinite(bounds.radius) ? "The layout is too large to draw." : "The layout did not stay finite.";
    }
    return "";
  }, [devices.length, positions]);
  const shownError = layoutProblem || (webglMissing ? "WebGL is not available." : renderError);

  const paint = useCallback(() => {
    const background = themeColor("--bg");
    sceneRef.current?.setColors(
      background,
      themeColor(TOPO_LINK_VAR),
      themeColor(TOPO_CARD_INK_VAR),
      themeColor(TOPO_CARD_VAR),
      devices.map((device) => ({ id: device.id, name: device.name, color: nodeColor(device), source: device.source, shape: shapeOf(device), unknown: device.unknown })),
    );
  }, [devices]);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const labelsRef = useRef(labels);
  const portsRef = useRef(ports);
  const pulsesRef = useRef(pulses);
  const rotateRef = useRef(rotate);
  const presentingRef = useRef(presenting);
  const shortRef = useRef(shortNames);
  const selectedRef = useRef(selected);
  labelsRef.current = labels;
  portsRef.current = ports;
  pulsesRef.current = pulses;
  rotateRef.current = rotate;
  presentingRef.current = presenting;
  shortRef.current = shortNames;
  selectedRef.current = selected;

  const syncSceneSize = useCallback((fitOnce: boolean) => {
    const stage = stageRef.current;
    const size = drawingBufferSize(stage?.clientWidth ?? 0, stage?.clientHeight ?? 0);
    if (!size) {
      if (view === "3d" && devices.length > 0) setRenderError("The diagram area has no size.");
      return false;
    }
    setRenderError((current) => (current === "The diagram area has no size." ? "" : current));
    const scene = sceneRef.current;
    if (!scene) return false;
    if (!scene.resize()) return false;
    if (fitOnce && !fittedRef.current) {
      scene.fit();
      fittedRef.current = true;
    }
    return true;
  }, [devices.length, view]);

  useEffect(() => {
    fittedRef.current = false;
  }, [devices, links, view]);

  const info = useMemo(() => parseDiagram(diagramSource), [diagramSource]);
  const linkedPlans = useLinkedDocuments(info.ipPlans, api.readIpPlan);
  const linkedCables = useLinkedDocuments(info.cableMaps, api.readCableMap);
  const linkedCircuits = useLinkedDocuments(info.circuitInventories, api.readCircuitInventory);
  const linkedRacks = useLinkedDocuments(info.rackElevations, api.readRackElevation);
  const nameOf = (id: string) => devices.find((device) => device.id === id)?.name ?? id;
  const openHref = useOpenHref();
  /** What a device or link offers on right-click: its details here, then the documents its tags name. */
  const openItemMenu = (item: { device: string } | { link: string }, at: { x: number; y: number }) => {
    if (presenting) return;
    const link = "link" in item ? links.find((edge) => edge.id === item.link) : undefined;
    const ends = "device" in item ? [item.device] : link ? [...new Set([link.localDevice, link.remoteDevice])] : [];
    if (ends.length === 0) return;
    const linked = linkedDocumentItems(
      topologyTags(diagramSource, devices, links, item),
      {
        ipPlans: readyPathDocuments(linkedPlans),
        cableMaps: readyPathDocuments(linkedCables),
        circuitInventories: readyPathDocuments(linkedCircuits),
        rackElevations: readyPathDocuments(linkedRacks),
      },
      openHref,
    );
    const active = document.activeElement;
    openLibraryMenu({
      title: ends.map(nameOf).join(" – "),
      items: [
        ...ends.map((id) => ({ label: link ? `Show details of ${nameOf(id)}` : "Show details", onSelect: () => setSelected(id) })),
        ...linked.map((entry, index) => (index === 0 ? { ...entry, separated: true } : entry)),
      ],
      at,
      returnFocus: active instanceof HTMLElement || active instanceof SVGElement ? active : null,
    });
  };
  const menuRef = useRef(openItemMenu);
  useLayoutEffect(() => {
    menuRef.current = openItemMenu;
  });

  useEffect(() => {
    if (view !== "3d" || !webgl || devices.length === 0 || layoutProblem) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dead = false;
    void import("../topology/scene").then(async ({ mountTopologyScene }) => {
      if (dead || !canvasRef.current) return;
      try {
        const handle = await mountTopologyScene(
          canvasRef.current,
          devices.map((device) => ({ id: device.id, name: device.name, color: nodeColor(device), source: device.source, shape: shapeOf(device), unknown: device.unknown })),
          links.map((link) => ({
            localDevice: link.localDevice,
            remoteDevice: link.remoteDevice,
            localPort: link.localPort,
            remotePort: link.remotePort,
            offset: 0,
            id: link.id,
          })),
          setSelected,
          (message) => {
            if (!dead) setRenderError(message);
          },
          (item, at) => menuRef.current(item, at),
        );
        if (dead) {
          handle.dispose();
          return;
        }
        sceneRef.current = handle;
        handle.setHighlight?.(traceRef.current.on ? traceRef.current.hops : []);
        handle.setDimmed?.([...dimmedRef.current.devices], [...dimmedRef.current.links]);
        paintRef.current();
        handle.setShowLabels(labelsRef.current);
        handle.setShowPorts(portsRef.current);
        handle.setPulses(pulsesRef.current);
        handle.setAutoRotate(rotateRef.current);
        handle.setPresentation(presentingRef.current);
        handle.setShortNames?.(shortRef.current);
        handle.setSelection?.(selectedRef.current);
        syncSceneSize(true);
      } catch (err: unknown) {
        if (!dead) setRenderError(err instanceof Error ? err.message : "The 3-D view could not render.");
      }
    });
    return () => {
      dead = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // Label, pulse, and presentation toggles update the live scene. They must not rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, webgl, devices, links, layoutProblem]);

  useEffect(() => {
    dimmedRef.current = dimmed;
    sceneRef.current?.setDimmed?.([...dimmed.devices], [...dimmed.links]);
  }, [dimmed, view]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(rotate);
    sceneRef.current?.setPresentation(presenting);
    sceneRef.current?.setShowLabels(labels);
    sceneRef.current?.setShowPorts(ports);
    sceneRef.current?.setPulses(pulses);
    sceneRef.current?.setShortNames?.(shortNames);
    sceneRef.current?.setSelection?.(selected);
  }, [rotate, presenting, labels, ports, pulses, shortNames, selected]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    syncSceneSize(true);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      syncSceneSize(true);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [syncSceneSize, view, shownError]);

  useEffect(() => {
    const onAppearance = () => {
      setThemeEpoch((value) => value + 1);
      paint();
    };
    window.addEventListener("nerdgram-appearance", onAppearance);
    return () => window.removeEventListener("nerdgram-appearance", onAppearance);
  }, [paint]);

  const zoomBy = useCallback((factor: number) => {
    if (view === "3d") sceneRef.current?.zoomBy(factor);
    else setZoom((value) => clampZoom(value * factor));
  }, [view]);

  const fitView = useCallback(() => {
    sceneRef.current?.fit();
    fittedRef.current = true;
    setZoom(1);
    setFitToken((value) => value + 1);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!wheelZooms(event)) {
        if (view !== "3d") return;
        event.preventDefault();
        const pan = wheelPan(event.deltaX, event.deltaY, event.shiftKey);
        sceneRef.current?.panBy(pan.x, pan.y);
        return;
      }
      event.preventDefault();
      zoomBy(event.deltaY > 0 ? 1 / 1.1 : 1.1);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [view, zoomBy, shownError]);

  const toggleFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await stage.requestFullscreen();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (event.key === "Escape" && presenting && !document.fullscreenElement) {
        setPresenting(false);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(1.1);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomBy(1 / 1.1);
      } else if (event.key === "t" || event.key === "T") {
        event.preventDefault();
        sceneRef.current?.setTopView?.();
      }
    };
    window.addEventListener("keydown", onKey);
    const onFull = () => {
      syncSceneSize(false);
      fitView();
    };
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [presenting, toggleFullscreen, zoomBy, syncSceneSize, fitView]);

  const selectedDevice = devices.find((device) => device.id === selected) ?? null;
  const selectedLinks = links.filter((link) => link.localDevice === selected || link.remoteDevice === selected);
  const platforms = new Set(devices.map((device) => device.platform).filter(Boolean));

  const bodyStyle = { "--topology-side-width": `${split.side}px` } as CSSProperties;
  const backToDiagram = useCallback(() => {
    const opener = window.opener as OpenerTab | null;
    void returnToEditor({
      diagramPath,
      opener: opener && typeof opener === "object" ? opener : null,
      origin: window.location.origin,
      focusOpener: () => {
        try {
          window.opener?.focus();
        } catch {
          // A cross-origin opener cannot be focused. The handshake focuses the editor instead.
        }
      },
      close: () => {
        window.close();
        return window.closed;
      },
      navigate: () => navigate(editorHref(diagramPath)),
    });
  }, [diagramPath, navigate]);

  return (
    <div className={`topology-page${presenting ? " is-presenting" : ""}`}>
      <header className="topology-toolbar" hidden={presenting}>
        <div className="topology-toggles" role="group" aria-label="Topology view">
          <button type="button" className={`btn${view === "3d" ? " btn-primary" : " btn-ghost"}`} aria-pressed={view === "3d"} onClick={() => { setRenderError(""); setView("3d"); }}>
            3-D view
          </button>
          <button type="button" className={`btn${view === "2d" ? " btn-primary" : " btn-ghost"}`} aria-pressed={view === "2d"} onClick={() => { setRenderError(""); setView("2d"); }}>
            2-D view
          </button>
          <button type="button" className="btn btn-ghost" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.1)}>
            −
          </button>
          <button type="button" className="btn btn-ghost" aria-label="Zoom in" onClick={() => zoomBy(1.1)}>
            +
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void toggleFullscreen()}>
            Full screen
          </button>
          <button type="button" className={`btn btn-ghost${presenting ? " is-active" : ""}`} aria-pressed={presenting} onClick={() => setPresenting((value) => !value)}>
            Presentation
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => sceneRef.current?.setTopView?.()}>
            Top view
          </button>
          <button type="button" className="btn btn-ghost" onClick={fitView}>
            Reset view
          </button>
        </div>
        <HeaderActions docs="topology">
          <button type="button" className="btn btn-ghost" onClick={backToDiagram}>
            Back to diagram
          </button>
        </HeaderActions>
      </header>
      {presenting ? (
        <>
          <button type="button" className="btn btn-ghost topology-back" onClick={backToDiagram}>
            Back to diagram
          </button>
          <button type="button" className="btn btn-primary topology-exit" onClick={() => setPresenting(false)}>
            Exit presentation
          </button>
        </>
      ) : null}
      {lensSource.available && !presenting ? (
        <div className="topology-lens layer-picker" role="group" aria-label="Layer">
          <div className="lens-row">
            <LensRow
              catalog={lensSource.catalog}
              lens={lens}
              hint={lensHint}
              viewOptions={viewOptions}
              current={lensChoice}
              onLens={chooseLens}
              onView={(next) => setChoice(next ?? lensById(lens).view)}
            />
          </div>
        </div>
      ) : null}
      {error ? <p className="error-banner">{error}</p> : null}
      {warning ? <p className="editor-banner" role="status">{warning}</p> : null}
      <div className="topology-body" ref={bodyRef} style={bodyStyle}>
        <div className={`topology-stage${view === "3d" ? " is-3d" : ""}`} ref={stageRef} data-fit={fitToken}>
          <div className="topology-diagram-scroll">
            {view === "3d" && webgl && !layoutProblem ? <canvas ref={canvasRef} className="topology-canvas" aria-label="3-D topology" /> : null}
            {view === "2d" && !layoutProblem ? (
              <div className="topology-scroll-size" style={{ width: `${Math.round(zoom * 1000) / 10}%`, height: `${Math.round(zoom * 1000) / 10}%` }}>
                <FlatView
                  devices={devices}
                  links={links}
                  positions={positions}
                  bounds={flat}
                  labels={labels}
                  shortNames={shortNames}
                  themeEpoch={themeEpoch}
                  ports={ports}
                  pulses={pulses}
                  selected={selected}
                  fitToken={fitToken}
                  traceIds={new Set(traceOn ? traceHops : [])}
                  dimmed={dimmed}
                  onSelect={setSelected}
                  onMenu={openItemMenu}
                />
              </div>
            ) : null}
          </div>
          {shownError ? (
            <div className="topology-render-error" role="alert">
              <p>{view === "3d" ? `3-D view couldn't render: ${shownError}` : `The topology view couldn't render: ${shownError}`}</p>
              {view === "3d" ? (
                <button type="button" className="btn btn-primary" onClick={() => { setRenderError(""); setView("2d"); }}>
                  Switch to 2-D
                </button>
              ) : null}
            </div>
          ) : null}
          <p className="topology-hint">Drag to orbit. Scroll to move. Hold Ctrl or Cmd and scroll, or pinch, to zoom. Click a device to inspect, or right-click for more.</p>
          <ul className="topology-legend" aria-label="Legend">
            {ROLE_ORDER.filter((role) => devices.some((device) => roleOf(device) === role)).map((role) => (
              <li key={role}>
                <DeviceSwatch shape={role} role={role} />
                {ROLE_LABEL[role]}
              </li>
            ))}
            {devices.some((device) => device.unknown) ? (
              <li>
                <DeviceSwatch shape={kind === "ports" ? "other" : "router"} role="other" unknown />
                {kind === "ports" ? "Unknown vendor" : "Unknown neighbor"}
              </li>
            ) : null}
          </ul>
        </div>
        <EditorDivider
          className="topology-split"
          label="Resize diagram and details. Right arrow widens the diagram."
          value={split.diagram}
          min={split.diagramMin}
          max={split.diagramMax}
          step={TOPOLOGY_STEP}
          valueText={`${Math.round(split.side)} pixel details panel`}
          onChange={split.setDiagram}
          onReset={split.onReset}
          onHome={split.onReset}
          onPointerDown={split.onPointerDown}
          onPointerMove={split.onPointerMove}
          onPointerUp={split.onPointerUp}
        />
        <aside className="topology-side">
          {summary ? <p className="topology-coverage">{summary}</p> : null}
          {kind !== "ports" && devices.some((device) => device.unknown) ? (
            <p className="topology-coverage">A dashed node is an unknown neighbor. Its router was not in this paste.</p>
          ) : null}
          {kind === "ports" ? (
            <section aria-label="Vendor data">
              <h2>Vendor data</h2>
              <p>
                {ouiStatus?.status
                  ? `${ouiStatus.status}. Vendors show as Unknown until a refresh.`
                  : ouiStatus
                    ? `${ouiStatus.source === "cache" ? "Local refresh" : "IEEE snapshot"} ${ouiStatus.generatedAt}. MA-L ${ouiStatus.counts["MA-L"] ?? 0}, MA-M ${ouiStatus.counts["MA-M"] ?? 0}, MA-S ${ouiStatus.counts["MA-S"] ?? 0}, CID ${ouiStatus.counts.CID ?? 0}.`
                    : "Names come from the bundled IEEE snapshot."}{" "}
                Refresh downloads the IEEE tables into a local cache and does not run on its own.
              </p>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setOuiNote("");
                  void api
                    .syncOui()
                    .then(async (result) => {
                      const next = await api.topology(diagramPath, null, { rebuild: true });
                      setDevices(next.model?.devices ?? []);
                      setLinks(next.model?.links ?? []);
                      setSummary(next.model?.summary ?? "");
                      setKind(next.model?.kind ?? "");
                      setOuiStatus({ source: "cache", generatedAt: result.syncedAt, counts: result.counts });
                      setOuiNote(`Saved ${result.rows} assignments. The view was rebuilt.`);
                    })
                    .catch((err: unknown) => setOuiNote(err instanceof Error ? err.message : "The vendor refresh failed. The existing snapshot is unchanged."));
                }}
              >
                Refresh vendor data
              </button>
              {ouiNote ? <p>{ouiNote}</p> : null}
            </section>
          ) : null}
          <section aria-label="Stats">
            <h2>Stats</h2>
            <p>{devices.filter((device) => !device.source).length} neighbors</p>
            <p>{links.length} adjacencies</p>
            <p>{platforms.size} platforms</p>
          </section>
          <section>
            <h2>Show</h2>
            <label><input type="checkbox" checked={labels} onChange={(event) => setLabels(event.target.checked)} /> Labels</label>
            <label><input type="checkbox" checked={shortNames} onChange={(event) => setShortNames(event.target.checked)} /> Short names</label>
            <label><input type="checkbox" checked={ports} onChange={(event) => setPorts(event.target.checked)} /> Interface labels</label>
            <label><input type="checkbox" checked={pulses} onChange={(event) => setPulses(event.target.checked)} /> Link pulses</label>
            <label><input type="checkbox" checked={rotate} onChange={(event) => setRotate(event.target.checked)} /> Auto-rotate</label>
            {traceHops.length > 0 ? (
              <label>
                <input type="checkbox" checked={traceOn} onChange={(event) => setTraceOn(event.target.checked)} /> Highlight trace path
              </label>
            ) : null}
          </section>
          <section>
            <h2>Neighbors</h2>
            <ul className="topology-neighbors">
              {devices.map((device) => {
                const role = roleOf(device);
                const count = links.filter((link) => link.localDevice === device.id || link.remoteDevice === device.id).length;
                const meta = [device.platform, device.managementIp].filter(Boolean).join(" · ");
                return (
                  <li key={device.id}>
                    <button type="button" className="topology-neighbor" aria-pressed={device.id === selected} aria-label={device.name} title={device.name} onClick={() => setSelected(device.id)}>
                      <DeviceSwatch shape={shapeOf(device)} role={role} unknown={device.unknown} />
                      <span className="topology-neighbor-copy">
                        <span className="topology-neighbor-name">{labelText(device.name, shortNames)}</span>
                        <span className="topology-neighbor-meta">{meta || ROLE_LABEL[role]}</span>
                      </span>
                      <span className="topology-neighbor-count">{count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          {selectedDevice ? (
            <section aria-label="Device detail">
              <h2 title={selectedDevice.name}>{labelText(selectedDevice.name, shortNames)}</h2>
              <p>{selectedDevice.platform || "Platform not recorded"}</p>
              <p>{ROLE_LABEL[roleOf(selectedDevice)]}</p>
              {selectedDevice.capability ? <p>{selectedDevice.capability}</p> : null}
              <p>{selectedLinks.length} adjacencies</p>
              <p>{selectedDevice.managementIp || "No management address"}</p>
              <p>{selectedDevice.software || "No software version"}</p>
              <ul>
                {selectedLinks.map((link) => (
                  <li key={link.id}>
                    {nameOf(link.localDevice)} {link.localPort} to {nameOf(link.remoteDevice)} {link.remotePort}
                    {link.mtu ? `, MTU ${link.mtu}` : ""}
                    {link.note ? ` (${link.note})` : ""}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function centroid(devices: Device[], point: (id: string) => { x: number; y: number }): { x: number; z: number } {
  if (devices.length === 0) return { x: 0, z: 0 };
  let x = 0;
  let z = 0;
  for (const device of devices) {
    const at = point(device.id);
    x += at.x;
    z += at.y;
  }
  return { x: x / devices.length, z: z / devices.length };
}

/** Width of the text at 100px, using the same canvas measurement the card uses. */
function measureFlatText(text: string, font: string): number {
  if (typeof document === "undefined") return text.length * 56;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return text.length * 56;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif";
  context.font = font.replace("sans-serif", family);
  const width = context.measureText(text).width;
  return Number.isFinite(width) && width > 0 ? width : text.length * 56;
}

function LabelLeader({
  node,
  card,
  halfWidth,
  halfHeight,
}: {
  node: { x: number; y: number };
  card: { x: number; z: number };
  halfWidth: number;
  halfHeight: number;
}) {
  const line = leaderSegment({ x: node.x, z: node.y }, card, halfWidth, halfHeight);
  return (
    <line
      className="topology-leader"
      x1={line.x1 - node.x}
      y1={line.z1 - node.y}
      x2={line.x2 - node.x}
      y2={line.z2 - node.y}
    />
  );
}

function offsetLinks(links: LinkEdge[]): (LinkEdge & { index: number; count: number })[] {
  const groups = new Map<string, LinkEdge[]>();
  for (const link of links) {
    const key = [link.localDevice, link.remoteDevice].sort().join("|");
    const list = groups.get(key) ?? [];
    list.push(link);
    groups.set(key, list);
  }
  const drawn: (LinkEdge & { index: number; count: number })[] = [];
  for (const list of groups.values()) {
    list.forEach((link, index) => {
      drawn.push({ ...link, index, count: list.length });
    });
  }
  return drawn;
}

function FlatView({
  devices,
  links,
  positions,
  bounds,
  labels,
  shortNames,
  themeEpoch,
  ports,
  pulses,
  selected,
  fitToken,
  traceIds,
  dimmed,
  onSelect,
  onMenu,
}: {
  devices: Device[];
  links: LinkEdge[];
  positions: Map<string, { x: number; y: number; z: number }>;
  bounds: { cx: number; cy: number; cz: number; radius: number };
  labels: boolean;
  shortNames: boolean;
  themeEpoch: number;
  ports: boolean;
  pulses: boolean;
  selected: string;
  fitToken: number;
  traceIds: Set<string>;
  /** Devices and links the lens leaves out. */
  dimmed: { devices: Set<string>; links: Set<string> };
  onSelect: (id: string) => void;
  /** Right-click, a long press, or the Menu key on a device or link. */
  onMenu: (item: { device: string } | { link: string }, at: { x: number; y: number }) => void;
}) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panDrag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const drag = useRef<{ id: string; x: number; y: number } | null>(null);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [hovered, setHovered] = useState("");
  const svgRef = useRef<SVGSVGElement>(null);
  const [panePx, setPanePx] = useState(0);
  const [glyphOverrun, setGlyphOverrun] = useState<Record<string, number>>({});
  const [seenFit, setSeenFit] = useState(fitToken);
  if (seenFit !== fitToken) {
    setSeenFit(fitToken);
    setPan({ x: 0, y: 0 });
    setMoved({});
  }
  const point = (id: string) => {
    const base = positions.get(id) ?? { x: 0, y: 0, z: 0 };
    const extra = moved[id];
    return { x: (extra?.x ?? base.x) - bounds.cx, y: (extra?.y ?? base.z) - bounds.cz };
  };
  const shownCards = new Map(
    devices.map((device) => {
      const revealed = device.id === selected || device.id === hovered;
      const shown = labelText(device.name, shortNames && !revealed);
      return [device.id, { ...flatLabelCard(shown, measureFlatText), shown }] as const;
    }),
  );
  const overrunPx = new Map(
    [...shownCards].map(([id, card]) => [id, glyphOverrun[`${id}\n${card.shown}`] ?? 0] as const),
  );
  const forceVisible = new Set<string>();
  if (selected) forceVisible.add(selected);
  if (hovered) forceVisible.add(hovered);
  const anchorsFor = (widths: ReadonlyMap<string, number> | null) =>
    devices.map((device) => {
      const at = point(device.id);
      const card = shownCards.get(device.id);
      const width = widths?.get(device.id) ?? card?.width ?? 0.4;
      return {
        id: device.id,
        x: at.x,
        z: at.y,
        halfWidth: width / 2,
        halfHeight: (card?.height ?? 0.3) / 2,
        priority: device.id === selected ? 4 : device.source ? 2 : 1,
      };
    });
  const center = centroid(devices, point);
  let labelPlaces = placeLabels(anchorsFor(null), center);
  let fitted = widenFlatLabels(shownCards, labelPlaces, bounds.radius, panePx, overrunPx, forceVisible);
  for (let pass = 0; pass < 3 && panePx > 0; pass += 1) {
    const nextPlaces = placeLabels(anchorsFor(fitted.widths), center);
    const next = widenFlatLabels(shownCards, nextPlaces, bounds.radius, panePx, overrunPx, forceVisible);
    labelPlaces = nextPlaces;
    const changed = [...next.widths].some(([id, width]) => Math.abs(width - (fitted.widths.get(id) ?? 0)) > 1e-3);
    fitted = next;
    if (!changed) break;
  }
  const half = fitted.half;
  // The devices a selected one connects to stay lit with it.
  const beside = new Set(links.flatMap((link) => (link.localDevice === selected ? [link.remoteDevice] : link.remoteDevice === selected ? [link.localDevice] : [])));
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const box = svg.getBoundingClientRect();
      const drawn = Math.min(box.width, box.height);
      setPanePx((current) => (Math.abs(current - drawn) < 0.5 ? current : drawn));
      if (!(drawn > 0) || half <= 0) return;
      const scale = drawn / (half * 2);
      if (!(scale > 0)) return;
      const updates: Record<string, number> = {};
      for (const node of svg.querySelectorAll<SVGGElement>(".topology-label-card")) {
        const id = node.dataset.id ?? "";
        const shown = node.dataset.shown ?? "";
        const textWidth = Number(node.dataset.textWidth);
        const text = node.querySelector("text")?.getBoundingClientRect();
        if (!id || !text || !(textWidth > 0)) continue;
        const overrun = Math.max(0, text.width - textWidth * scale);
        const key = `${id}\n${shown}`;
        updates[key] = overrun;
      }
      setGlyphOverrun((current) => mergeGlyphOverrun(current, updates) ?? current);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [half, shortNames, themeEpoch]);
  return (
    <svg
      ref={svgRef}
      className={`topology-flat${pulses && devices.length <= 80 ? " is-live" : ""}`}
      viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`}
      role="img"
      aria-label="2-D topology"
      onContextMenu={(event) => {
        // The menu can take the pointer before the button comes up.
        drag.current = null;
        panDrag.current = null;
        if (event.shiftKey && event.button === 2) return;
        const target = event.target as Element;
        const device = target.closest<SVGElement>("[data-device]")?.dataset.device;
        const link = target.closest<SVGElement>("[data-link-hit]")?.dataset.linkHit;
        if (!device && !link) return;
        event.preventDefault();
        const box = target.getBoundingClientRect();
        const at = event.clientX === 0 && event.clientY === 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: event.clientX, y: event.clientY };
        onMenu(device ? { device } : { link: link ?? "" }, at);
      }}
      onPointerDown={(event) => {
        if (event.button === 2) return;
        if (event.target !== event.currentTarget && !(event.target as Element).matches("[data-link-hit]")) return;
        panDrag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
      }}
      onPointerMove={(event) => {
        if (panDrag.current) {
          setPan({
            x: panDrag.current.px + (event.clientX - panDrag.current.x) * 0.01,
            y: panDrag.current.py + (event.clientY - panDrag.current.y) * 0.01,
          });
          return;
        }
        if (!drag.current) return;
        const svg = event.currentTarget;
        const rect = svg.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width - 0.5) * bounds.radius * 2.8;
        const y = ((event.clientY - rect.top) / rect.height - 0.5) * bounds.radius * 2.8;
        setMoved((current) => ({ ...current, [drag.current!.id]: { x: x - drag.current!.x, y: y - drag.current!.y } }));
      }}
      onPointerUp={() => {
        drag.current = null;
        panDrag.current = null;
      }}
    >
      <DeviceMarkDefs />
      <g transform={`translate(${pan.x} ${pan.y})`}>
        {offsetLinks(links).map((link, order) => {
          const a = point(link.localDevice);
          const b = point(link.remoteDevice);
          const curve = curvePoints({ x: a.x, y: 0, z: a.y }, { x: b.x, y: 0, z: b.y }, link.index, link.count);
          const d = curve.map((spot, index) => `${index === 0 ? "M" : "L"} ${spot.x} ${spot.z}`).join(" ");
          const dim = selected && link.localDevice !== selected && link.remoteDevice !== selected;
          const traced = traceIds.has(link.localDevice) && traceIds.has(link.remoteDevice);
          const outside = dimmed.links.has(link.id);
          return (
            <Fragment key={link.id}>
              <path
                d={d}
                data-link={link.id}
                className={`topology-link${link.count > 1 ? " is-bundle" : ""}${pulses && !outside ? " is-pulse" : ""}${dim ? " is-dim" : ""}${traced ? " is-traced" : ""}${outside ? " is-lens-dim" : ""}`}
              />
              {pulses && !outside && !dim ? (
                <path d={d} pathLength={1} className={`topology-flow${link.count > 1 ? " is-bundle" : ""}`} style={{ animationDelay: `${((order * 0.37) % 1) * -2.6}s` }} />
              ) : null}
              <path d={d} data-link-hit={link.id} className="topology-link-hit" />
            </Fragment>
          );
        })}
        {devices.map((device) => {
          const at = point(device.id);
          const role = roleOf(device);
          const revealed = device.id === selected || device.id === hovered;
          const stored = shownCards.get(device.id);
          const shown = stored?.shown ?? device.name;
          const card = stored ?? flatLabelCard(shown, measureFlatText);
          const width = fitted.widths.get(device.id) ?? card.width;
          const dim = Boolean(selected) && device.id !== selected && !beside.has(device.id);
          const outside = dimmed.devices.has(device.id);
          const place = labelPlaces.get(device.id);
          const showLabel = labels && (place?.visible || revealed);
          return (
            <g
              key={device.id}
              className={[dim ? "is-dim" : "", outside ? "is-lens-dim" : ""].filter(Boolean).join(" ") || undefined}
              data-device={device.id}
              transform={`translate(${at.x} ${at.y})`}
              onPointerEnter={() => setHovered(device.id)}
              onPointerLeave={() => setHovered((current) => (current === device.id ? "" : current))}
            >
              <DeviceMark shape={shapeOf(device)} role={role} source={device.source} selected={device.id === selected} hot={device.id === hovered} unknown={device.unknown} traced={traceIds.has(device.id)} />
              <circle
                r={NODE_MARK_RADIUS}
                className="topology-hit"
                tabIndex={0}
                role="button"
                aria-label={device.name}
                onFocus={() => setHovered(device.id)}
                onBlur={() => setHovered((current) => (current === device.id ? "" : current))}
                onPointerDown={(event) => {
                  if (event.button === 2) return;
                  drag.current = { id: device.id, x: at.x, y: at.y };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onClick={() => onSelect(device.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(device.id);
                  }
                }}
              />
              {showLabel && place?.leader ? (
                <LabelLeader node={at} card={{ x: place.x, z: place.z }} halfWidth={width / 2} halfHeight={card.height / 2} />
              ) : null}
              {showLabel ? (
                <g
                  className="topology-label-card"
                  data-id={device.id}
                  data-shown={shown}
                  data-text-width={card.textWidth}
                  transform={`translate(${(place?.x ?? at.x) - at.x} ${(place?.z ?? at.y) - at.y})`}
                >
                  <rect x={-width / 2} y={-card.height / 2} width={width} height={card.height} rx={card.height * 0.25} />
                  <text className="topology-label" y={0} fontSize={FLAT_LABEL_FONT} textAnchor="middle" dominantBaseline="middle">
                    {shown}
                  </text>
                </g>
              ) : null}
              {ports
                ? links
                    .filter((link) => link.localDevice === device.id || link.remoteDevice === device.id)
                    .slice(0, 3)
                    .map((link, index) => (
                      <text key={link.id} className="topology-port" y={0.45 + index * 0.22} textAnchor="middle">
                        {link.localDevice === device.id ? link.localPort : link.remotePort}
                      </text>
                    ))
                : null}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
