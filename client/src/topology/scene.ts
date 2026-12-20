import { appendLinkBeam, FLOOR_RENDER_ORDER, LINK_RENDER_ORDER, PULSE_RENDER_ORDER } from "./beams";
import { boundsOf, fitCamera, layoutBoundsSane, layoutTopology } from "./layout";
import { labelSize, labelSpriteScale, labelText, placeLabels, LABEL_FONT, type LabelSize } from "./labels";
import { curvePoints, pointAlong, relativeLuminance, TOPO_BUNDLE_VAR, TOPO_CARD_LINE_VAR, TOPO_FLOOR_VAR, TOPO_LINK_VAR, TOPO_RING_VAR, usedThemeColor, type DeviceRole } from "./look";
import { drawingBufferSize, drawingPixelRatio } from "./viewport";

/** A device a lens leaves out, as faint as a dimmed node in the editor preview. */
const LENS_DIM_OPACITY = 0.22;
/** Its name card stays a little stronger, so the layout still reads. */
const LENS_DIM_LABEL_OPACITY = 0.35;

export type SceneNode = { id: string; name: string; color: string; source: boolean; role: DeviceRole };
export type SceneLink = {
  localDevice: string;
  remoteDevice: string;
  localPort: string;
  remotePort: string;
  offset: number;
  /** The link's ID, so a lens can dim it. */
  id?: string;
};

export type SceneHandle = {
  /** Returns false when the pane has no size yet. The buffer is left unchanged. */
  resize: () => boolean;
  fit: () => void;
  zoomBy: (factor: number) => void;
  panBy: (x: number, y: number) => void;
  setAutoRotate: (on: boolean) => void;
  setPresentation: (on: boolean) => void;
  setShowLabels: (on: boolean) => void;
  setShowPorts: (on: boolean) => void;
  setPulses: (on: boolean) => void;
  setShortNames: (on: boolean) => void;
  setSelection: (id: string) => void;
  setHighlight: (ids: string[]) => void;
  /** Dim the devices and links a lens leaves out. Empty lists show everything. */
  setDimmed: (devices: string[], links: string[]) => void;
  setTopView: () => void;
  setColors: (background: string, line: string, ink: string, card: string, nodes: SceneNode[]) => void;
  dispose: () => void;
};

/** A click that ends a drag should not select a node. */
export function pointerDragged(down: { x: number; y: number }, up: { x: number; y: number }, threshold = 4): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) > threshold;
}

export async function mountTopologyScene(
  canvas: HTMLCanvasElement,
  nodes: SceneNode[],
  links: SceneLink[],
  onPick: (id: string) => void,
  onError?: (message: string) => void,
): Promise<SceneHandle> {
  const THREE = await import("three");
  const probe = document.createElement("canvas").getContext("webgl");
  if (!probe) throw new Error("WebGL is not available");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const positions = layoutTopology(nodes, links);
  const bounds = boundsOf(positions.values());
  if (!layoutBoundsSane(bounds, nodes.length)) {
    throw new Error(
      Number.isFinite(bounds.radius) ? "The layout is too large to draw." : "The layout did not stay finite.",
    );
  }
  const framed = fitCamera(bounds);
  const camera = new THREE.PerspectiveCamera(50, 1, framed.near, framed.far);
  const themeLine = usedThemeColor(TOPO_LINK_VAR);
  const themeInk = usedThemeColor("--topo-card-ink");
  const themeCard = usedThemeColor("--topo-card");
  const themeGround = usedThemeColor(TOPO_FLOOR_VAR);
  const themeRing = usedThemeColor(TOPO_RING_VAR);
  const darkScene = relativeLuminance(usedThemeColor("--bg")) < 0.2;
  const lamp = darkScene ? usedThemeColor("--ink") : usedThemeColor("--bg-elevated");
  const ambient = new THREE.AmbientLight(lamp, darkScene ? 0.34 : 0.58);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(lamp, darkScene ? 0.95 : 0.82);
  sun.position.set(bounds.cx + 8, bounds.cy + 12, bounds.cz + 5);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(lamp, darkScene ? 0.22 : 0.28);
  fill.position.set(bounds.cx - 8, bounds.cy + 4, bounds.cz - 6);
  scene.add(fill);
  let reach = 0.8;
  for (const point of positions.values()) {
    reach = Math.max(reach, Math.hypot(point.x - bounds.cx, point.z - bounds.cz));
  }
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(reach * 1.18, 64),
    new THREE.MeshBasicMaterial({ color: themeGround, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(bounds.cx, -0.22, bounds.cz);
  ground.renderOrder = FLOOR_RENDER_ORDER;
  scene.add(ground);
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(reach * 0.96, 0.8), Math.max(reach * 1.06, 1), 64),
    new THREE.MeshBasicMaterial({ color: themeRing, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  halo.renderOrder = FLOOR_RENDER_ORDER;
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(bounds.cx, -0.21, bounds.cz);
  scene.add(halo);

  const chassis = sharedChassis(THREE);
  const padGeometry = new THREE.CircleGeometry(0.34, 24);
  const pulseGeometry = new THREE.SphereGeometry(0.07, 10, 8);
  const meshes = new Map<
    string,
    {
      mesh: InstanceType<typeof THREE.Mesh>;
      pad: InstanceType<typeof THREE.Mesh>;
      sprite: InstanceType<typeof THREE.Sprite>;
      label: HTMLCanvasElement;
      texture: InstanceType<typeof THREE.CanvasTexture>;
      name: string;
      color: string;
      source: boolean;
      point: { x: number; y: number; z: number };
      labelVisible: boolean;
    }
  >();
  const portSprites: InstanceType<typeof THREE.Sprite>[] = [];
  for (const node of nodes) {
    const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
    const material = new THREE.MeshStandardMaterial({
      color: node.color,
      roughness: 0.42,
      metalness: 0.05,
      emissive: node.color,
      emissiveIntensity: node.source ? 0.22 : 0.04,
    });
    const mesh = new THREE.Mesh(chassis[node.role] ?? chassis.other, material);
    mesh.position.set(point.x, point.y, point.z);
    mesh.userData = { id: node.id };
    const pad = new THREE.Mesh(
      padGeometry,
      new THREE.MeshBasicMaterial({ color: node.color, transparent: true, opacity: 0.38, depthWrite: false }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(point.x, point.y - 0.16, point.z);
    if (node.source) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.34, 0.46, 28),
        new THREE.MeshBasicMaterial({ color: usedThemeColor("--topo-source"), transparent: true, opacity: 0.9, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(point.x, point.y - 0.15, point.z);
      scene.add(ring);
    }
    const labeled = labelSprite(THREE, node.name, themeInk, themeCard, nodes.length);
    labeled.sprite.position.set(point.x, point.y + 0.55, point.z);
    labeled.sprite.userData = { id: node.id };
    scene.add(mesh);
    scene.add(pad);
    scene.add(labeled.sprite);
    meshes.set(node.id, {
      mesh,
      pad,
      sprite: labeled.sprite,
      label: labeled.canvas,
      texture: labeled.texture,
      name: node.name,
      color: node.color,
      source: node.source,
      point,
      labelVisible: true,
    });
  }
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.4, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: usedThemeColor("--accent"), transparent: true, opacity: 1, depthWrite: false }),
  );
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.visible = false;
  scene.add(selectRing);
  placeLabelHeights(meshes, "", true);

  const linkDraw: {
    id: string;
    local: string;
    remote: string;
    bundled: boolean;
    pulse: InstanceType<typeof THREE.Mesh>;
    curve: { x: number; y: number; z: number }[];
  }[] = [];
  const focusGeometry = new THREE.BufferGeometry();
  const dimGeometry = new THREE.BufferGeometry();
  const linkSide = { side: THREE.DoubleSide };
  const focusMaterial = new THREE.MeshBasicMaterial({ color: themeLine, ...linkSide });
  focusMaterial.opacity = 1;
  focusMaterial.transparent = false;
  const dimMaterial = new THREE.MeshBasicMaterial({ color: themeLine, transparent: true, opacity: 0.38, depthWrite: false, ...linkSide });
  const focusLine = new THREE.Mesh(focusGeometry, focusMaterial);
  const dimLine = new THREE.Mesh(dimGeometry, dimMaterial);
  const linkRadius = Math.min(0.22, Math.max(0.07, bounds.radius * 0.012));
  const bundleColor = usedThemeColor(TOPO_BUNDLE_VAR);
  const bundleGeometry = new THREE.BufferGeometry();
  const dimBundleGeometry = new THREE.BufferGeometry();
  const bundleMaterial = new THREE.MeshBasicMaterial({ color: bundleColor, ...linkSide });
  bundleMaterial.opacity = 1;
  bundleMaterial.transparent = false;
  const dimBundleMaterial = new THREE.MeshBasicMaterial({ color: bundleColor, transparent: true, opacity: 0.38, depthWrite: false, ...linkSide });
  const bundleLine = new THREE.Mesh(bundleGeometry, bundleMaterial);
  const dimBundleLine = new THREE.Mesh(dimBundleGeometry, dimBundleMaterial);
  for (const mesh of [focusLine, dimLine, bundleLine, dimBundleLine]) mesh.renderOrder = LINK_RENDER_ORDER;
  scene.add(focusLine);
  scene.add(dimLine);
  scene.add(bundleLine);
  scene.add(dimBundleLine);
  const pulseMaterial = new THREE.MeshBasicMaterial({ color: themeLine });
  const bundlePulseMaterial = new THREE.MeshBasicMaterial({ color: bundleColor });
  const pulseScale = Math.min(3.2, Math.max(1.15, bounds.radius * 0.16));
  const grouped = new Map<string, SceneLink[]>();
  for (const link of links) {
    const key = [link.localDevice, link.remoteDevice].sort().join("|");
    const list = grouped.get(key) ?? [];
    list.push(link);
    grouped.set(key, list);
  }
  for (const list of grouped.values()) {
    list.forEach((link, index) => {
      const a = positions.get(link.localDevice);
      const b = positions.get(link.remoteDevice);
      if (!a || !b) return;
      const curve = curvePoints(a, b, index, list.length);
      const bundled = list.length > 1;
      const pulse = new THREE.Mesh(pulseGeometry, bundled ? bundlePulseMaterial : pulseMaterial);
      pulse.scale.set(pulseScale, pulseScale, pulseScale);
      pulse.visible = false;
      pulse.renderOrder = PULSE_RENDER_ORDER;
      scene.add(pulse);
      linkDraw.push({ id: link.id ?? "", local: link.localDevice, remote: link.remoteDevice, bundled, pulse, curve });
      const port = labelSprite(THREE, `${link.localPort} – ${link.remotePort}`, themeInk, themeCard, nodes.length);
      const mid = pointAlong(curve, 0.5);
      port.sprite.position.set(mid.x, mid.y + 0.16, mid.z);
      port.sprite.visible = false;
      scene.add(port.sprite);
      portSprites.push(port.sprite);
    });
  }

  let auto = false;
  let presenting = false;
  let pulses = false;
  let shortNames = false;
  let selectedId = "";
  let highlighted = new Set<string>();
  let lensDevices = new Set<string>();
  let lensLinks = new Set<string>();
  let hoverId = "";
  let labelsOn = true;
  let fitLimits = framed;
  let yaw = 0.6;
  let pitch = 0.35;
  let distance = framed.distance;
  let dragging = false;
  let panning = false;
  let dragged = false;
  let lastX = 0;
  let lastY = 0;
  const pointerDown = { x: 0, y: 0 };
  let pausedUntil = 0;
  const target = new THREE.Vector3(bounds.cx, bounds.cy, bounds.cz);

  const placeCamera = () => {
    const cos = Math.cos(pitch);
    camera.position.set(
      target.x + distance * cos * Math.sin(yaw),
      target.y + distance * Math.sin(pitch),
      target.z + distance * cos * Math.cos(yaw),
    );
    camera.lookAt(target);
  };
  const fit = () => {
    distance = fitLimits.distance;
    yaw = 0.6;
    pitch = 0.35;
    target.set(bounds.cx, bounds.cy, bounds.cz);
    camera.near = fitLimits.near;
    camera.far = fitLimits.far;
    camera.updateProjectionMatrix();
    placeCamera();
  };
  const writeMesh = (geometry: InstanceType<typeof THREE.BufferGeometry>, line: { visible: boolean }, points: number[]) => {
    if (points.length < 9) {
      line.visible = false;
      return;
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.boundingSphere = null;
    line.visible = true;
  };
  const rebuildLinks = () => {
    const bright: number[] = [];
    const dim: number[] = [];
    const bundleBright: number[] = [];
    const bundleDim: number[] = [];
    for (const link of linkDraw) {
      const outside = lensLinks.has(link.id);
      const involved = !outside && highlighted.size > 0
        ? highlighted.has(link.local) && highlighted.has(link.remote)
        : !outside && (!selectedId || link.local === selectedId || link.remote === selectedId);
      const dest = link.bundled ? (involved ? bundleBright : bundleDim) : involved ? bright : dim;
      appendLinkBeam(dest, link.curve, linkRadius);
    }
    writeMesh(focusGeometry, focusLine, bright);
    writeMesh(dimGeometry, dimLine, dim);
    writeMesh(bundleGeometry, bundleLine, bundleBright);
    writeMesh(dimBundleGeometry, dimBundleLine, bundleDim);
  };
  const resize = (): boolean => {
    const parent = canvas.parentElement;
    const size = drawingBufferSize(parent?.clientWidth ?? 0, parent?.clientHeight ?? 0);
    if (!size) return false;
    renderer.setPixelRatio(drawingPixelRatio(size.width, size.height, window.devicePixelRatio || 1));
    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    return true;
  };
  let labelInk = themeInk;
  let labelCard = themeCard;
  let labelLine = usedThemeColor(TOPO_CARD_LINE_VAR);
  const paintNode = (id: string, ink: string, card: string, full: boolean) => {
    const item = meshes.get(id);
    if (!item) return;
    const shown = labelText(item.name, shortNames && !full);
    const size = labelSize(shown, window.devicePixelRatio || 1, meshes.size);
    item.label.width = size.width;
    item.label.height = size.height;
    paintLabel(item.label, size, ink, card, labelLine, item.texture);
    const scale = labelSpriteScale(size, presenting ? 0.48 : 0.36);
    item.sprite.scale.set(scale.x, scale.y, scale.z);
    item.sprite.visible = labelsOn && (full || item.labelVisible);
  };
  const repaintLabels = (ink: string, card: string) => {
    for (const id of meshes.keys()) paintNode(id, ink, card, id === hoverId);
  };
  /** Node opacity: a lens dims what it leaves out, and a trace fades what is off the path. */
  const fadeNodes = () => {
    for (const [nodeId, item] of meshes) {
      const outside = lensDevices.has(nodeId);
      const traced = highlighted.has(nodeId);
      const opacity = outside ? LENS_DIM_OPACITY : highlighted.size === 0 || traced ? 1 : 0.4;
      const material = item.mesh.material;
      if (material instanceof THREE.MeshStandardMaterial) {
        material.opacity = opacity;
        material.transparent = opacity < 1;
      }
      const pad = item.pad.material;
      if (pad instanceof THREE.MeshBasicMaterial) pad.opacity = outside ? 0.38 * LENS_DIM_OPACITY : 0.38;
      item.sprite.material.opacity = outside ? LENS_DIM_LABEL_OPACITY : 1;
    }
  };
  const showPulses = () => {
    for (const link of linkDraw) link.pulse.visible = pulses && !lensLinks.has(link.id);
  };
  const markChassis = (id: string, hot: boolean) => {
    const item = meshes.get(id);
    if (!item) return;
    const chosen = Boolean(selectedId) && id === selectedId;
    const traced = highlighted.has(id);
    const material = item.mesh.material;
    if (material instanceof THREE.MeshStandardMaterial) {
      material.emissive = new THREE.Color(chosen || hot || traced ? usedThemeColor("--accent") : item.color);
      material.emissiveIntensity = chosen ? 0.55 : traced ? 0.7 : hot ? 0.28 : 0.04;
    }
  };
  const revealHover = () => {
    if (hoverId) paintNode(hoverId, labelInk, labelCard, true);
  };
  const refreshFit = (move: boolean) => {
    let reach = bounds.radius;
    for (const item of meshes.values()) {
      if (!item.labelVisible) continue;
      const dx = item.sprite.position.x - bounds.cx;
      const dy = item.sprite.position.y - bounds.cy;
      const dz = item.sprite.position.z - bounds.cz;
      const extent = Math.max(item.sprite.scale.x, item.sprite.scale.y) / 2;
      reach = Math.max(reach, Math.hypot(dx, dy, dz) + extent);
    }
    fitLimits = fitCamera({ ...bounds, radius: reach });
    camera.near = fitLimits.near;
    camera.far = fitLimits.far;
    camera.updateProjectionMatrix();
    if (move) {
      distance = fitLimits.distance;
      placeCamera();
    }
  };
  const scaleLabels = () => {
    repaintLabels(labelInk, labelCard);
    placeLabelHeights(meshes, selectedId, labelsOn);
    revealHover();
    refreshFit(false);
  };
  resize();
  scaleLabels();
  rebuildLinks();
  fit();

  const onPointerDown = (event: PointerEvent) => {
    dragging = true;
    dragged = false;
    panning = event.shiftKey || event.button === 2;
    lastX = event.clientX;
    lastY = event.clientY;
    pointerDown.x = event.clientX;
    pointerDown.y = event.clientY;
    pausedUntil = performance.now() + 4000;
    canvas.setPointerCapture(event.pointerId);
  };
  let hoverFromPointer = (_event: PointerEvent) => {};
  const onPointerLeave = () => {
    if (!hoverId) return;
    const previous = hoverId;
    hoverId = "";
    paintNode(previous, labelInk, labelCard, false);
    markChassis(previous, false);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) {
      hoverFromPointer(event);
      return;
    }
    if (pointerDragged(pointerDown, { x: event.clientX, y: event.clientY })) dragged = true;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (!dragged) return;
    if (panning) {
      target.x -= dx * 0.01;
      target.y += dy * 0.01;
    } else {
      yaw -= dx * 0.008;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.008));
    }
    placeCamera();
  };
  const onPointerUp = () => {
    dragging = false;
    panning = false;
  };
  const zoomBy = (factor: number) => {
    if (!Number.isFinite(factor) || factor <= 0) return;
    distance = Math.max(fitLimits.minDistance, Math.min(fitLimits.maxDistance, distance / factor));
    pausedUntil = performance.now() + 4000;
    placeCamera();
  };
  const panBy = (x: number, y: number) => {
    const scale = distance * 0.002;
    target.x += x * scale;
    target.y -= y * scale;
    pausedUntil = performance.now() + 4000;
    placeCamera();
  };
  const raycaster = new THREE.Raycaster();
  const pickables = [...meshes.values()].map((item) => item.mesh);
  const pointerHit = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return "";
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    const hits = raycaster.intersectObjects(pickables, false);
    return hits[0]?.object.userData.id ?? "";
  };
  hoverFromPointer = (event) => {
    const id = pointerHit(event);
    if (id === hoverId) return;
    const previous = hoverId;
    hoverId = id;
    if (previous) {
      paintNode(previous, labelInk, labelCard, false);
      markChassis(previous, false);
    }
    if (hoverId) {
      paintNode(hoverId, labelInk, labelCard, true);
      markChassis(hoverId, true);
    }
  };
  const onClick = (event: MouseEvent) => {
    if (dragged) return;
    const id = pointerHit(event);
    if (id) onPick(id);
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    onError?.("The WebGL context was lost.");
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextlost", onLost);

  let frame = 0;
  const tick = () => {
    if (auto && performance.now() > pausedUntil && !dragging) {
      yaw += 0.003;
      placeCamera();
    }
    if (pulses) {
      const now = performance.now();
      const wave = 0.55 + 0.45 * Math.abs(Math.sin(now / 280));
      const glow = 0.95 * wave;
      focusMaterial.opacity = glow;
      focusMaterial.transparent = glow < 1;
      dimMaterial.opacity = 0.16 * wave;
      linkDraw.forEach((link, index) => {
        const at = pointAlong(link.curve, ((now / 1400) + index * 0.17) % 1);
        link.pulse.position.set(at.x, at.y, at.z);
      });
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  };
  tick();

  return {
    resize,
    fit,
    zoomBy,
    panBy,
    setAutoRotate: (on) => {
      auto = on;
    },
    setPresentation: (on) => {
      presenting = on;
      scaleLabels();
    },
    setShowLabels: (on) => {
      labelsOn = on;
      placeLabelHeights(meshes, selectedId, labelsOn);
      revealHover();
      refreshFit(false);
    },
    setShowPorts: (on) => {
      for (const sprite of portSprites) sprite.visible = on;
    },
    setPulses: (on) => {
      pulses = on;
      if (!on) {
        focusMaterial.opacity = 1;
        bundleMaterial.opacity = 1;
        focusMaterial.transparent = false;
        bundleMaterial.transparent = false;
        dimMaterial.opacity = 0.38;
        dimBundleMaterial.opacity = 0.38;
      }
      showPulses();
    },
    setShortNames: (on) => {
      shortNames = on;
      repaintLabels(labelInk, labelCard);
      placeLabelHeights(meshes, selectedId, labelsOn);
      revealHover();
      refreshFit(false);
    },
    setSelection: (id) => {
      selectedId = id;
      const accent = usedThemeColor("--accent");
      for (const [nodeId, item] of meshes) {
        const on = !id || nodeId === id;
        const material = item.mesh.material;
        if (material instanceof THREE.MeshStandardMaterial) {
          material.opacity = on ? 1 : 0.34;
          material.transparent = !on;
          material.emissive = new THREE.Color(on && id ? accent : item.color);
          material.emissiveIntensity = on && id ? 0.95 : 0.08;
        }
        item.mesh.scale.set(on && id ? 1.35 : 1, on && id ? 1.35 : 1, on && id ? 1.35 : 1);
        const padMaterial = item.pad.material;
        if (padMaterial instanceof THREE.MeshBasicMaterial) {
          padMaterial.color = new THREE.Color(on && id ? accent : item.color);
          padMaterial.opacity = on && id ? 0.9 : 0.28;
        }
      }
      const chosen = id ? meshes.get(id) : undefined;
      selectRing.visible = Boolean(chosen);
      if (chosen) selectRing.position.set(chosen.point.x, chosen.point.y - 0.14, chosen.point.z);
      const ringMaterial = selectRing.material;
      if (ringMaterial instanceof THREE.MeshBasicMaterial) ringMaterial.color = new THREE.Color(accent);
      placeLabelHeights(meshes, selectedId, labelsOn);
      revealHover();
      rebuildLinks();
      refreshFit(false);
    },
    setHighlight: (ids) => {
      highlighted = new Set(ids);
      const accent = usedThemeColor("--accent");
      for (const [nodeId, item] of meshes) {
        const traced = highlighted.has(nodeId);
        const material = item.mesh.material;
        if (material instanceof THREE.MeshStandardMaterial) {
          material.emissive = new THREE.Color(traced ? accent : item.color);
          material.emissiveIntensity = traced ? 0.7 : item.source ? 0.22 : 0.04;
        }
      }
      fadeNodes();
      rebuildLinks();
    },
    setDimmed: (devices, links) => {
      lensDevices = new Set(devices);
      lensLinks = new Set(links);
      fadeNodes();
      showPulses();
      rebuildLinks();
    },
    setTopView: () => {
      yaw = 0;
      pitch = 1.15;
      distance = fitLimits.distance;
      target.set(bounds.cx, bounds.cy, bounds.cz);
      camera.near = fitLimits.near;
      camera.far = fitLimits.far;
      camera.updateProjectionMatrix();
      placeCamera();
    },
    setColors: (background, line, ink, card, nextNodes) => {
      scene.background = new THREE.Color(background);
      const dark = relativeLuminance(background) < 0.2;
      const lamp = dark ? usedThemeColor("--ink") : usedThemeColor("--bg-elevated");
      ambient.color = new THREE.Color(lamp);
      ambient.intensity = dark ? 0.34 : 0.58;
      sun.color = new THREE.Color(lamp);
      sun.intensity = dark ? 0.95 : 0.82;
      fill.color = new THREE.Color(lamp);
      fill.intensity = dark ? 0.22 : 0.28;
      const lineColor = new THREE.Color(line);
      const bundle = new THREE.Color(usedThemeColor(TOPO_BUNDLE_VAR));
      focusMaterial.color = lineColor;
      dimMaterial.color = lineColor;
      pulseMaterial.color = lineColor;
      bundleMaterial.color = bundle;
      dimBundleMaterial.color = bundle;
      bundlePulseMaterial.color = bundle;
      const groundMaterial = ground.material;
      if (groundMaterial instanceof THREE.MeshBasicMaterial) groundMaterial.color = new THREE.Color(usedThemeColor(TOPO_FLOOR_VAR));
      const haloMaterial = halo.material;
      if (haloMaterial instanceof THREE.MeshBasicMaterial) haloMaterial.color = new THREE.Color(usedThemeColor(TOPO_RING_VAR));
      labelInk = ink;
      labelCard = card;
      labelLine = usedThemeColor(TOPO_CARD_LINE_VAR);
      for (const node of nextNodes) {
        const item = meshes.get(node.id);
        const material = item?.mesh.material;
        if (material instanceof THREE.MeshStandardMaterial) {
          material.color = new THREE.Color(node.color);
          const hot = node.id === hoverId;
          const chosen = Boolean(selectedId) && node.id === selectedId;
          material.emissive = new THREE.Color(chosen || hot ? usedThemeColor("--accent") : node.color);
          material.emissiveIntensity = chosen ? 0.55 : hot ? 0.28 : 0.04;
        }
        const padMaterial = item?.pad.material;
        if (padMaterial instanceof THREE.MeshBasicMaterial) padMaterial.color = new THREE.Color(node.color);
        if (item) {
          item.name = node.name;
          item.color = node.color;
        }
      }
      repaintLabels(ink, card);
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("webglcontextlost", onLost);
      renderer.dispose();
    },
  };
}

function sharedChassis(THREE: typeof import("three")): Record<DeviceRole, InstanceType<typeof THREE.BufferGeometry>> {
  return {
    switch: new THREE.BoxGeometry(0.5, 0.12, 0.28),
    router: new THREE.BoxGeometry(0.34, 0.2, 0.26),
    firewall: new THREE.BoxGeometry(0.3, 0.24, 0.3),
    ap: new THREE.CylinderGeometry(0.16, 0.18, 0.1, 16),
    phone: new THREE.BoxGeometry(0.14, 0.24, 0.08),
    server: new THREE.BoxGeometry(0.22, 0.3, 0.22),
    other: new THREE.BoxGeometry(0.2, 0.2, 0.2),
  };
}

function paintLabel(
  canvas: HTMLCanvasElement,
  size: LabelSize,
  ink: string,
  card: string,
  border: string,
  texture: { needsUpdate: boolean },
): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  const ratio = canvas.width / Math.max(size.cssWidth, 1);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.scale(ratio, ratio);
  context.fillStyle = card;
  roundRect(context, 2, 2, size.cssWidth - 4, size.cssHeight - 4, 8);
  context.fill();
  context.strokeStyle = border;
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = ink;
  context.font = LABEL_FONT;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(size.text, size.cssWidth / 2, size.cssHeight / 2);
  context.restore();
  texture.needsUpdate = true;
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function labelSprite(THREE: typeof import("three"), name: string, ink: string, card: string, labelCount: number) {
  const size = labelSize(name, window.devicePixelRatio || 1, labelCount);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const texture = new THREE.CanvasTexture(canvas);
  paintLabel(canvas, size, ink, card, usedThemeColor(TOPO_CARD_LINE_VAR), texture);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  const scale = labelSpriteScale(size);
  sprite.scale.set(scale.x, scale.y, scale.z);
  return { sprite, canvas, texture, size };
}

function placeLabelHeights(
  items: Map<
    string,
    {
      sprite: { position: { set: (x: number, y: number, z: number) => void }; scale: { x: number; y: number }; visible: boolean };
      point: { x: number; y: number; z: number };
      labelVisible: boolean;
    }
  >,
  selected = "",
  labelsOn = true,
): void {
  let cx = 0;
  let cz = 0;
  for (const item of items.values()) {
    cx += item.point.x;
    cz += item.point.z;
  }
  const count = Math.max(items.size, 1);
  const placed = placeLabels(
    [...items.entries()].map(([id, item]) => ({
      id,
      x: item.point.x,
      z: item.point.z,
      halfWidth: Math.max(item.sprite.scale.x / 2, 0.2),
      halfHeight: Math.max(item.sprite.scale.y / 2, 0.12),
      priority: id === selected ? 4 : 0,
    })),
    { x: cx / count, z: cz / count },
  );
  for (const [id, item] of items) {
    const spot = placed.get(id) ?? { x: item.point.x, z: item.point.z, y: 0, visible: true, leader: false };
    item.labelVisible = spot.visible || id === selected;
    item.sprite.visible = labelsOn && item.labelVisible;
    item.sprite.position.set(spot.x, item.point.y + 0.55 + spot.y, spot.z);
  }
}

