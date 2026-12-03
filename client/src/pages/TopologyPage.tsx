import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { HeaderActions } from "../components/HeaderActions";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";
import { displayName } from "../lib/paths";
import { boundsOf, layoutTopology, parallelShift } from "../topology/layout";
import type { SceneHandle } from "../topology/scene";

type Device = {
  id: string;
  name: string;
  platform: string;
  capability: string;
  capabilityClass: string;
  managementIp: string;
  software: string;
  source: boolean;
};
type LinkEdge = {
  id: string;
  localDevice: string;
  localPort: string;
  remoteDevice: string;
  remotePort: string;
  mtu: string;
};

const CLASSES = ["router", "switch", "wlan", "phone", "station", "other"] as const;

function themeColor(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || "currentColor";
}

function nodeColor(device: Device): string {
  return themeColor(`--topo-${device.capabilityClass}`);
}

export function TopologyPage() {
  const params = useParams();
  const diagramPath = decodeURIComponent(params["*"] || "");
  const [warning, setWarning] = useState("");
  const [webglNote, setWebglNote] = useState("");
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [devices, setDevices] = useState<Device[]>([]);
  const [links, setLinks] = useState<LinkEdge[]>([]);
  const [selected, setSelected] = useState("");
  const [labels, setLabels] = useState(true);
  const [ports, setPorts] = useState(false);
  const [pulses, setPulses] = useState(true);
  const [presenting, setPresenting] = useState(false);
  const [rotate, setRotate] = useState(false);
  const [error, setError] = useState("");
  const [fitToken, setFitToken] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  usePageTitle(pageTitle(displayName(diagramPath) || "Topology"));

  useEffect(() => {
    let cancelled = false;
    void api
      .topology(diagramPath)
      .then((result) => {
        if (cancelled) return;
        setDevices(result.model?.devices ?? []);
        setLinks(result.model?.links ?? []);
        setView(result.view);
        setWarning(result.warning || "");
        setSelected(result.model?.devices.find((device) => device.source)?.id ?? result.model?.devices[0]?.id ?? "");
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open the topology view.");
      });
    return () => {
      cancelled = true;
    };
  }, [diagramPath]);

  const webgl = useMemo(() => {
    try {
      return Boolean(document.createElement("canvas").getContext("webgl"));
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (!webgl && view === "3d") {
      setView("2d");
      setWebglNote("WebGL is not available, so this is the 2-D view.");
    }
  }, [view, webgl]);

  const positions = useMemo(() => layoutTopology(devices, links), [devices, links]);
  const flat = useMemo(() => {
    const points = [...positions.values()].map((point) => ({ x: point.x, y: point.z, z: 0 }));
    return boundsOf(points);
  }, [positions]);

  const paint = useCallback(() => {
    const background = themeColor("--bg");
    const line = themeColor("--line");
    sceneRef.current?.setColors(
      background,
      line,
      themeColor("--ink"),
      devices.map((device) => ({ id: device.id, name: labels ? device.name : "", color: nodeColor(device), source: device.source })),
    );
  }, [devices, labels]);

  useEffect(() => {
    if (view !== "3d" || !webgl || devices.length === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dead = false;
    void import("../topology/scene").then(async ({ mountTopologyScene }) => {
      if (dead || !canvasRef.current) return;
      try {
        const handle = await mountTopologyScene(
          canvasRef.current,
          devices.map((device) => ({ id: device.id, name: device.name, color: nodeColor(device), source: device.source })),
          links.map((link) => ({
            localDevice: link.localDevice,
            remoteDevice: link.remoteDevice,
            localPort: link.localPort,
            remotePort: link.remotePort,
            offset: 0,
          })),
          setSelected,
        );
        if (dead) {
          handle.dispose();
          return;
        }
        sceneRef.current = handle;
        paint();
        handle.setShowLabels(labels);
        handle.setShowPorts(ports);
        handle.setPulses(pulses);
        handle.fit();
      } catch {
        if (!dead) {
          setView("2d");
          setWebglNote("WebGL is not available, so this is the 2-D view.");
        }
      }
    });
    return () => {
      dead = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [view, webgl, devices, links, paint]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(rotate);
    sceneRef.current?.setPresentation(presenting);
    sceneRef.current?.setShowLabels(labels);
    sceneRef.current?.setShowPorts(ports);
    sceneRef.current?.setPulses(pulses);
  }, [rotate, presenting, labels, ports, pulses]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      sceneRef.current?.resize();
      sceneRef.current?.fit();
      setFitToken((value) => value + 1);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onAppearance = () => paint();
    window.addEventListener("nerdgram-appearance", onAppearance);
    return () => window.removeEventListener("nerdgram-appearance", onAppearance);
  }, [paint]);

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
      }
    };
    window.addEventListener("keydown", onKey);
    const onFull = () => {
      sceneRef.current?.resize();
      sceneRef.current?.fit();
      setFitToken((value) => value + 1);
    };
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [presenting, toggleFullscreen]);

  const selectedDevice = devices.find((device) => device.id === selected) ?? null;
  const selectedLinks = links.filter((link) => link.localDevice === selected || link.remoteDevice === selected);
  const platforms = new Set(devices.map((device) => device.platform).filter(Boolean));
  const nameOf = (id: string) => devices.find((device) => device.id === id)?.name ?? id;

  return (
    <div className={`topology-page${presenting ? " is-presenting" : ""}`}>
      <header className="topology-toolbar">
        <Link className="btn btn-ghost" to={`/edit/${diagramPath}`}>
          Back to diagram
        </Link>
        <HeaderActions docs="topology" />
        <div className="topology-toggles" role="group" aria-label="Topology view">
          <button type="button" className={`btn${view === "3d" ? " btn-primary" : " btn-ghost"}`} aria-pressed={view === "3d"} onClick={() => setView("3d")}>
            3-D view
          </button>
          <button type="button" className={`btn${view === "2d" ? " btn-primary" : " btn-ghost"}`} aria-pressed={view === "2d"} onClick={() => setView("2d")}>
            2-D view
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void toggleFullscreen()}>
            Full screen
          </button>
          <button type="button" className={`btn btn-ghost${presenting ? " is-active" : ""}`} aria-pressed={presenting} onClick={() => setPresenting((value) => !value)}>
            Presentation
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => sceneRef.current?.fit() ?? setFitToken((value) => value + 1)}>
            Reset view
          </button>
        </div>
      </header>
      {presenting ? (
        <button type="button" className="btn btn-primary topology-exit" onClick={() => setPresenting(false)}>
          Exit presentation
        </button>
      ) : null}
      {error ? <p className="error-banner">{error}</p> : null}
      {warning ? <p className="editor-banner" role="status">{warning}</p> : null}
      {webglNote ? <p className="editor-banner" role="status">{webglNote}</p> : null}
      <div className="topology-body">
        <div className="topology-stage" ref={stageRef} data-fit={fitToken}>
          {view === "3d" && webgl ? <canvas ref={canvasRef} className="topology-canvas" aria-label="3-D topology" /> : null}
          {view === "2d" || !webgl ? (
            <FlatView
              devices={devices}
              links={links}
              positions={positions}
              bounds={flat}
              labels={labels}
              ports={ports}
              pulses={pulses}
              selected={selected}
              fitToken={fitToken}
              onSelect={setSelected}
            />
          ) : null}
          <ul className="topology-legend" aria-label="Legend">
            {CLASSES.map((name) => (
              <li key={name}>
                <span className="topology-swatch" style={{ background: `var(--topo-${name})` }} />
                {name}
              </li>
            ))}
          </ul>
        </div>
        <aside className="topology-side">
          <section aria-label="Stats">
            <h2>Stats</h2>
            <p>{devices.filter((device) => !device.source).length} neighbors</p>
            <p>{links.length} adjacencies</p>
            <p>{platforms.size} platforms</p>
          </section>
          <section>
            <h2>Show</h2>
            <label><input type="checkbox" checked={labels} onChange={(event) => setLabels(event.target.checked)} /> Labels</label>
            <label><input type="checkbox" checked={ports} onChange={(event) => setPorts(event.target.checked)} /> Interface labels</label>
            <label><input type="checkbox" checked={pulses} onChange={(event) => setPulses(event.target.checked)} /> Link pulses</label>
            <label><input type="checkbox" checked={rotate} onChange={(event) => setRotate(event.target.checked)} /> Auto-rotate</label>
          </section>
          <section>
            <h2>Neighbors</h2>
            <ul className="topology-neighbors">
              {devices.map((device) => (
                <li key={device.id}>
                  <button type="button" aria-pressed={device.id === selected} onClick={() => setSelected(device.id)}>
                    {device.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {selectedDevice && !presenting ? (
            <section aria-label="Device detail">
              <h2>{selectedDevice.name}</h2>
              <p>{selectedDevice.platform || "Platform not recorded"}</p>
              <p>{selectedDevice.capability || selectedDevice.capabilityClass}</p>
              <p>{selectedDevice.managementIp || "No management address"}</p>
              <p>{selectedDevice.software || "No software version"}</p>
              <ul>
                {selectedLinks.map((link) => (
                  <li key={link.id}>
                    {nameOf(link.localDevice)} {link.localPort} to {nameOf(link.remoteDevice)} {link.remotePort}
                    {link.mtu ? `, MTU ${link.mtu}` : ""}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
      {presenting && selectedDevice ? (
        <aside className="topology-overlay" aria-label="Device detail">
          <h2>{selectedDevice.name}</h2>
          <p>{selectedDevice.platform || "Platform not recorded"}</p>
          <p>{selectedDevice.managementIp || "No management address"}</p>
          <ul>
            {selectedLinks.map((link) => (
              <li key={link.id}>
                {nameOf(link.localDevice)} {link.localPort} to {nameOf(link.remoteDevice)} {link.remotePort}
                {link.mtu ? `, MTU ${link.mtu}` : ""}
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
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
  ports,
  pulses,
  selected,
  fitToken,
  onSelect,
}: {
  devices: Device[];
  links: LinkEdge[];
  positions: Map<string, { x: number; y: number; z: number }>;
  bounds: { cx: number; cy: number; cz: number; radius: number };
  labels: boolean;
  ports: boolean;
  pulses: boolean;
  selected: string;
  fitToken: number;
  onSelect: (id: string) => void;
}) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panDrag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ id: string; x: number; y: number } | null>(null);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setMoved({});
  }, [fitToken]);
  const point = (id: string) => {
    const base = positions.get(id) ?? { x: 0, y: 0, z: 0 };
    const extra = moved[id];
    return { x: (extra?.x ?? base.x) - bounds.cx, y: (extra?.y ?? base.z) - bounds.cz };
  };
  return (
    <svg
      className="topology-flat"
      viewBox={`${-bounds.radius * 1.4} ${-bounds.radius * 1.4} ${bounds.radius * 2.8} ${bounds.radius * 2.8}`}
      role="img"
      aria-label="2-D topology"
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return;
        panDrag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
      }}
      onWheel={(event) => {
        event.preventDefault();
        setZoom((value) => Math.max(0.4, Math.min(4, value * (event.deltaY > 0 ? 0.9 : 1.1))));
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
      <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
        {offsetLinks(links).map((link) => {
          const a = point(link.localDevice);
          const b = point(link.remoteDevice);
          const shift = parallelShift(a, b, link.index, link.count);
          return (
            <line
              key={link.id}
              x1={a.x + shift.x}
              y1={a.y + shift.y}
              x2={b.x + shift.x}
              y2={b.y + shift.y}
              className={pulses ? "topology-link is-pulse" : "topology-link"}
            />
          );
        })}
        {devices.map((device) => {
          const at = point(device.id);
          return (
            <g key={device.id} transform={`translate(${at.x} ${at.y})`}>
              <circle
                r={device.source ? 0.28 : 0.2}
                className={device.id === selected ? "topology-node is-selected" : "topology-node"}
                style={{ fill: `var(--topo-${device.capabilityClass})` }}
                tabIndex={0}
                role="button"
                aria-label={device.name}
                onPointerDown={(event) => {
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
              {labels ? (
                <text className="topology-label" y={-0.36} textAnchor="middle">
                  {device.name}
                </text>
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
