import { appendLinkTube, emptyLinkTube, FLOOR_RENDER_ORDER, LINK_RENDER_ORDER, type LinkTube } from "./beams";
import { deviceGeometries, finishTexture, FLOOR_Y, makeSkin, linkSocket, SHAPE_SIZE, type Skin, type SkinTheme } from "./devices";
import { boundsOf, FIT_FOV_DEG, FIT_PITCH, FIT_YAW, fitCamera, framingDistance, layoutBoundsSane, layoutTopology } from "./layout";
import { labelSize, labelSpriteScale, labelText, placeLabels, LABEL_FONT, type LabelSize } from "./labels";
import { curvePoints, mixColors, pointAlong, relativeLuminance, TOPO_BUNDLE_VAR, TOPO_CARD_LINE_VAR, TOPO_FLOOR_VAR, TOPO_LINK_VAR, TOPO_RING_VAR, usedThemeColor, type DeviceShape } from "./look";
import { drawingBufferSize, drawingPixelRatio } from "./viewport";

/** A device a lens leaves out, as faint as a dimmed node in the editor preview. */
const LENS_DIM_OPACITY = 0.22;
/** Its name card stays a little stronger, so the layout still reads. */
const LENS_DIM_LABEL_OPACITY = 0.35;
/** Past this many devices the models leave out their smallest parts. */
const DETAIL_LIMIT = 80;
/** The device the paste came from is drawn larger. */
const SOURCE_SCALE = 1.35;
const CHOSEN_SCALE = 1.22;
/** The tallest a name card is drawn, in CSS pixels. */
const MAX_LABEL_PX = 44;

export type SceneNode = { id: string; name: string; color: string; source: boolean; shape: DeviceShape; unknown?: boolean };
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

/** The drawn link nearest a point, within a few pixels of its line. Blank when none is. */
export function nearestLink(
  links: readonly { id: string; points: readonly { x: number; y: number }[] }[],
  point: { x: number; y: number },
  reach = 8,
): string {
  let best = "";
  let bestGap = reach;
  for (const link of links) {
    for (let index = 1; index < link.points.length; index += 1) {
      const a = link.points[index - 1]!;
      const b = link.points[index]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = dx * dx + dy * dy;
      const along = length > 0 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0;
      const gap = Math.hypot(point.x - a.x - dx * along, point.y - a.y - dy * along);
      if (gap <= bestGap) {
        best = link.id;
        bestGap = gap;
      }
    }
  }
  return best;
}

export async function mountTopologyScene(
  canvas: HTMLCanvasElement,
  nodes: SceneNode[],
  links: SceneLink[],
  onPick: (id: string) => void,
  onError?: (message: string) => void,
  /** A right-click, or a long press, on a device or link. A right-button drag pans and never opens it. */
  onMenu?: (item: { device: string } | { link: string }, at: { x: number; y: number }) => void,
): Promise<SceneHandle> {
  const [THREE, { RoundedBoxGeometry }, { RoomEnvironment }] = await Promise.all([
    import("three"),
    import("three/addons/geometries/RoundedBoxGeometry.js"),
    import("three/addons/environments/RoomEnvironment.js"),
  ]);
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
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const detail = nodes.length <= DETAIL_LIMIT;
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(item: T): T => {
    trash.push(item);
    return item;
  };
  const framed = fitCamera(bounds);
  const camera = new THREE.PerspectiveCamera(FIT_FOV_DEG, 1, framed.near, framed.far);
  const themeInk = usedThemeColor("--topo-card-ink");
  const themeCard = usedThemeColor("--topo-card");
  let theme = readTheme();
  const linkColor = usedThemeColor(TOPO_LINK_VAR);
  const bundleColor = usedThemeColor(TOPO_BUNDLE_VAR);

  // A small lit room to reflect, so metal and gloss read as metal and gloss. It is made here, not downloaded.
  const rooms = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = keep(rooms.fromScene(room, 0.04)).texture;
  room.dispose();
  rooms.dispose();
  const sun = new THREE.DirectionalLight(theme.lamp, 1);
  const fill = new THREE.DirectionalLight(theme.lamp, 0.3);
  fill.position.set(bounds.cx - 8, 5, bounds.cz - 6);
  scene.add(fill);
  let reach = 0.8;
  for (const point of positions.values()) {
    reach = Math.max(reach, Math.hypot(point.x - bounds.cx, point.z - bounds.cz));
  }
  const throwBy = reach + 2;
  sun.position.set(bounds.cx + throwBy * 0.7, throwBy * 1.7, bounds.cz + throwBy * 0.9);
  sun.target.position.set(bounds.cx, FLOOR_Y, bounds.cz);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -throwBy, right: throwBy, top: throwBy, bottom: -throwBy, near: 0.1, far: throwBy * 5 });
  scene.add(sun);
  scene.add(sun.target);
  // Nothing casts a new shadow while the camera moves, so they are drawn again only after a change.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  const redrawShadows = () => {
    renderer.shadowMap.needsUpdate = true;
  };
  const setLights = () => {
    sun.color = new THREE.Color(theme.lamp);
    sun.intensity = theme.dark ? 1.5 : 1.9;
    fill.color = new THREE.Color(theme.lamp);
    fill.intensity = theme.dark ? 0.5 : 0.6;
    scene.environmentIntensity = theme.dark ? 0.55 : 0.75;
  };

  const floorCanvas = document.createElement("canvas");
  floorCanvas.width = 1024;
  floorCanvas.height = 1024;
  const floorTexture = keep(new THREE.CanvasTexture(floorCanvas));
  floorTexture.colorSpace = THREE.SRGBColorSpace;
  floorTexture.anisotropy = 2;
  const paintFloor = () => {
    drawFloor(floorCanvas, usedThemeColor(TOPO_FLOOR_VAR), usedThemeColor(TOPO_RING_VAR), theme.dark);
    floorTexture.needsUpdate = true;
  };
  const floorSize = (reach + 1.6) * 2;
  const floorGeometry = keep(new THREE.PlaneGeometry(floorSize, floorSize));
  const ground = new THREE.Mesh(floorGeometry, keep(new THREE.MeshBasicMaterial({ map: floorTexture, transparent: true, depthWrite: false })));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(bounds.cx, FLOOR_Y - 0.004, bounds.cz);
  ground.renderOrder = FLOOR_RENDER_ORDER;
  scene.add(ground);
  const shadowMaterial = keep(new THREE.ShadowMaterial({ transparent: true, depthWrite: false }));
  const shadows = new THREE.Mesh(floorGeometry, shadowMaterial);
  shadows.rotation.x = -Math.PI / 2;
  shadows.position.set(bounds.cx, FLOOR_Y - 0.002, bounds.cz);
  shadows.receiveShadow = true;
  shadows.renderOrder = FLOOR_RENDER_ORDER + 1;
  scene.add(shadows);

  const models = deviceGeometries(THREE, RoundedBoxGeometry, nodes.map((node) => node.shape), detail);
  for (const model of models.values()) keep(model);
  const finish = keep(finishTexture(THREE));
  let skins = new Map<string, Skin>();
  const skinFor = (color: string, hot: boolean): Skin => {
    const key = `${color}|${hot}`;
    const current = skins.get(key);
    if (current) return current;
    const made = makeSkin(THREE, color, theme, hot);
    skins.set(key, made);
    return made;
  };
  const glowTexture = keep(new THREE.CanvasTexture(softDot()));
  const padGeometry = keep(new THREE.PlaneGeometry(1.7, 1.7));
  const meshes = new Map<
    string,
    {
      mesh: InstanceType<typeof THREE.Mesh>;
      material: InstanceType<typeof THREE.MeshStandardMaterial>;
      pad: InstanceType<typeof THREE.MeshBasicMaterial>;
      sprite: InstanceType<typeof THREE.Sprite>;
      label: HTMLCanvasElement;
      texture: InstanceType<typeof THREE.CanvasTexture>;
      name: string;
      color: string;
      unknown: boolean;
      shape: DeviceShape;
      source: boolean;
      size: number;
      grow: number;
      point: { x: number; y: number; z: number };
      labelY: number;
      labelSpot: { x: number; z: number };
      card: { x: number; y: number };
      labelVisible: boolean;
    }
  >();
  const portSprites: InstanceType<typeof THREE.Sprite>[] = [];
  const sourceRing = keep(new THREE.RingGeometry(0.82, 0.86, 72));
  const sourceMaterial = keep(new THREE.MeshBasicMaterial({ color: usedThemeColor("--topo-source"), transparent: true, opacity: 0.85, depthWrite: false }));
  for (const node of nodes) {
    const spot = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
    const point = { x: spot.x, y: FLOOR_Y, z: spot.z };
    const size = node.source ? SOURCE_SCALE : 1;
    const height = SHAPE_SIZE[node.shape];
    const skin = skinFor(node.color, false);
    const material = keep(
      new THREE.MeshStandardMaterial({
        map: skin.map,
        emissive: "#ffffff",
        emissiveMap: skin.light,
        roughness: 1,
        roughnessMap: finish,
        metalness: 1,
        metalnessMap: finish,
      }),
    );
    const mesh = new THREE.Mesh(models.get(node.shape), material);
    mesh.position.set(point.x, point.y, point.z);
    // The ports face the camera the view opens with.
    mesh.rotation.y = FIT_YAW;
    mesh.scale.set(size, size, size);
    mesh.castShadow = true;
    mesh.userData = { id: node.id };
    const pad = keep(new THREE.MeshBasicMaterial({ color: node.color, map: glowTexture, transparent: true, depthWrite: false }));
    const glow = new THREE.Mesh(padGeometry, pad);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(point.x, FLOOR_Y + 0.002, point.z);
    glow.scale.set(size, size, size);
    glow.renderOrder = FLOOR_RENDER_ORDER + 2;
    if (node.source) {
      const ring = new THREE.Mesh(sourceRing, sourceMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(point.x, FLOOR_Y + 0.004, point.z);
      ring.renderOrder = FLOOR_RENDER_ORDER + 2;
      scene.add(ring);
    }
    const labeled = labelSprite(THREE, node.name, themeInk, themeCard, nodes.length, node.color);
    keep(labeled.sprite.material);
    keep(labeled.texture);
    labeled.sprite.userData = { id: node.id };
    scene.add(mesh);
    scene.add(glow);
    scene.add(labeled.sprite);
    meshes.set(node.id, {
      mesh,
      material,
      pad,
      sprite: labeled.sprite,
      label: labeled.canvas,
      texture: labeled.texture,
      name: node.name,
      color: node.color,
      unknown: node.unknown ?? false,
      shape: node.shape,
      source: node.source,
      size,
      grow: size,
      point,
      labelY: FLOOR_Y + height.top * size + 0.4,
      labelSpot: { x: point.x, z: point.z },
      card: { x: labeled.sprite.scale.x, y: labeled.sprite.scale.y },
      labelVisible: true,
    });
  }
  const selectMaterial = keep(new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 1, depthWrite: false }));
  const selectRing = new THREE.Group();
  for (let part = 0; part < 3; part += 1) {
    const arc = new THREE.Mesh(keep(new THREE.RingGeometry(0.68, 0.75, 24, 1, (part * Math.PI * 2) / 3, Math.PI * 0.5)), selectMaterial);
    arc.rotation.x = -Math.PI / 2;
    arc.renderOrder = FLOOR_RENDER_ORDER + 2;
    selectRing.add(arc);
  }
  selectRing.visible = false;
  scene.add(selectRing);
  placeLabelHeights(meshes, "", true);

  const linkDraw: {
    id: string;
    local: string;
    remote: string;
    bundled: boolean;
    phase: number;
    curve: { x: number; y: number; z: number }[];
  }[] = [];
  // Thick enough to see from the opening distance, and thinner when many share the middle.
  const linkRadius = Math.max(0.034, Math.min(0.11, bounds.radius * 0.007) * Math.min(1, Math.sqrt(40 / Math.max(links.length, 1))));
  const makeLine = (color: string, opacity: number) => {
    const material = keep(
      new THREE.ShaderMaterial({
        vertexShader: LINK_VERTEX,
        fragmentShader: LINK_FRAGMENT,
        side: THREE.DoubleSide,
        transparent: opacity < 1,
        depthWrite: opacity === 1,
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uFlow: { value: new THREE.Color(mixColors(color, theme.tint, theme.dark ? 0.3 : 0.5)) },
          uOpacity: { value: opacity },
          uRadius: { value: linkRadius },
          uTime: { value: 0 },
          uPulse: { value: 0 },
        },
      }),
    );
    const line = new THREE.Mesh(keep(new THREE.BufferGeometry()), material);
    line.renderOrder = LINK_RENDER_ORDER;
    line.frustumCulled = false;
    line.castShadow = opacity === 1;
    scene.add(line);
    return { line, material };
  };
  const lines = {
    focus: makeLine(linkColor, 1),
    dim: makeLine(linkColor, 0.26),
    bundle: makeLine(bundleColor, 1),
    dimBundle: makeLine(bundleColor, 0.26),
  };
  const grouped = new Map<string, SceneLink[]>();
  for (const link of links) {
    const key = [link.localDevice, link.remoteDevice].sort().join("|");
    const list = grouped.get(key) ?? [];
    list.push(link);
    grouped.set(key, list);
  }
  for (const list of grouped.values()) {
    list.forEach((link, index) => {
      const near = meshes.get(link.localDevice);
      const away = meshes.get(link.remoteDevice);
      if (!near || !away) return;
      // Two links between the same pair can name it either way round, so the side comes from one order.
      const spot = link.localDevice > link.remoteDevice ? list.length - 1 - index : index;
      const beside = (spot - (list.length - 1) / 2) * Math.min(0.13, 0.36 / list.length);
      const dx = away.point.x - near.point.x;
      const dz = away.point.z - near.point.z;
      const a = linkSocket(near.shape, near.point, near.size, FIT_YAW, dx, dz, beside);
      const b = linkSocket(away.shape, away.point, away.size, FIT_YAW, -dx, -dz, -beside);
      const curve = curvePoints(a, b, spot, list.length, detail ? 28 : 12);
      linkDraw.push({ id: link.id ?? "", local: link.localDevice, remote: link.remoteDevice, bundled: list.length > 1, phase: (linkDraw.length * 0.37) % 1, curve });
      const port = labelSprite(THREE, `${link.localPort} – ${link.remotePort}`, themeInk, themeCard, nodes.length);
      keep(port.sprite.material);
      keep(port.texture);
      const mid = pointAlong(curve, 0.5);
      port.sprite.position.set(mid.x, mid.y + 0.2, mid.z);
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
  let paneHeight = 1;
  const target = { x: bounds.cx, y: 0.1, z: bounds.cz };
  /** Where the camera is, and where it is gliding to. */
  const view = { yaw: FIT_YAW, pitch: FIT_PITCH, distance: framed.distance, ...target };
  const goal = { ...view };
  let dragging = false;
  let panning = false;
  let dragged = false;
  let lastX = 0;
  let lastY = 0;
  const pointerDown = { x: 0, y: 0 };
  let pausedUntil = 0;
  /** True once someone orbits, zooms, or pans. Their view is kept until a button resets it. */
  let moved = false;
  let reframe = 0;

  /**
   * A name card sits outward of its device and above it. On the near side, outward is in front,
   * so there the card comes down to the floor and leaves the device clear. From close to floor
   * level it would still be in the way, so it moves back over the top instead.
   */
  const settleLabels = (yaw: number, pitch: number) => {
    const level = Math.cos(pitch);
    const above = Math.min(1, Math.max(0, (pitch - 0.1) / 0.3));
    for (const item of meshes.values()) {
      const outX = item.labelSpot.x - item.point.x;
      const outZ = item.labelSpot.z - item.point.z;
      const length = Math.hypot(outX, outZ);
      const toward = length > 0 ? Math.max(0, (outX * Math.sin(yaw) + outZ * Math.cos(yaw)) / length) : 0;
      // The middle device has links on every side, so its card stays above it.
      const keep = item.source ? 1 - level : 1 - Math.min(1, toward * level * 1.25) * (1 - above);
      const drop = item.source ? 0 : Math.min(1, toward * 1.6) * above;
      item.sprite.position.set(
        item.point.x + outX * keep,
        item.labelY + (FLOOR_Y + item.card.y / 2 - item.labelY) * drop,
        item.point.z + outZ * keep,
      );
      // A card right in front of the camera stops growing, so it cannot cover the picture.
      const spot = item.sprite.position;
      const away = Math.hypot(spot.x - camera.position.x, spot.y - camera.position.y, spot.z - camera.position.z);
      const tall = (item.card.y / Math.max(away, 0.01) / (2 * Math.tan((FIT_FOV_DEG * Math.PI) / 360))) * paneHeight;
      const size = Math.min(1, MAX_LABEL_PX / Math.max(tall, 1));
      item.sprite.scale.set(item.card.x * size, item.card.y * size, 1);
    }
  };
  const placeCamera = () => {
    const cos = Math.cos(view.pitch);
    camera.position.set(
      view.x + view.distance * cos * Math.sin(view.yaw),
      view.y + view.distance * Math.sin(view.pitch),
      view.z + view.distance * cos * Math.cos(view.yaw),
    );
    camera.lookAt(new THREE.Vector3(view.x, view.y, view.z));
    settleLabels(view.yaw, view.pitch);
  };
  /** Follow the pointer with no lag. */
  const snap = () => {
    Object.assign(view, goal);
    placeCamera();
  };
  /** Close part of the gap to the goal. Returns early when the camera is already there. */
  const glide = (seconds: number) => {
    if (still) return snap();
    const part = 1 - Math.exp(-seconds * 7);
    let moved = false;
    for (const key of ["yaw", "pitch", "distance", "x", "y", "z"] as const) {
      const gap = goal[key] - view[key];
      if (gap === 0) continue;
      moved = true;
      view[key] = Math.abs(gap) < 1e-4 ? goal[key] : view[key] + gap * part;
    }
    if (moved) placeCamera();
  };
  /** The distance that shows every device and name card from this angle. */
  const frameFrom = (yaw: number, pitch: number) => {
    const across = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const points: { x: number; y: number; z: number }[] = [];
    settleLabels(yaw, pitch);
    for (const item of meshes.values()) {
      points.push(item.point, { ...item.point, y: item.labelY });
      if (!labelsOn || !item.labelVisible) continue;
      const at = item.sprite.position;
      const half = item.card.x / 2;
      const tall = item.card.y / 2;
      for (const side of [-half, half]) {
        points.push({ x: at.x + across.x * side, y: at.y + tall, z: at.z + across.z * side });
        points.push({ x: at.x + across.x * side, y: at.y - tall, z: at.z + across.z * side });
      }
    }
    settleLabels(view.yaw, view.pitch);
    const distance = framingDistance(points, target, yaw, pitch, camera.aspect);
    return Math.max(fitLimits.minDistance, Math.min(fitLimits.maxDistance, Math.max(distance, 2.6)));
  };
  const lookFrom = (yaw: number, pitch: number) => {
    // Turn the short way round after a long spin.
    const turn = Math.PI * 2;
    view.yaw = yaw + ((((view.yaw - yaw + Math.PI) % turn) + turn) % turn) - Math.PI;
    Object.assign(goal, { yaw, pitch, distance: frameFrom(yaw, pitch), ...target });
    moved = false;
    camera.near = fitLimits.near;
    camera.far = fitLimits.far;
    camera.updateProjectionMatrix();
  };
  let opened = false;
  const fit = () => {
    lookFrom(FIT_YAW, FIT_PITCH);
    if (!opened) snap();
    opened = true;
  };
  const writeMesh = ({ line }: { line: InstanceType<typeof THREE.Mesh> }, tube: LinkTube) => {
    line.visible = tube.positions.length > 0;
    if (!line.visible) return;
    line.geometry.dispose();
    line.geometry.setAttribute("position", new THREE.Float32BufferAttribute(tube.positions, 3));
    line.geometry.setAttribute("normal", new THREE.Float32BufferAttribute(tube.normals, 3));
    line.geometry.setAttribute("flow", new THREE.Float32BufferAttribute(tube.flow, 2));
  };
  const rebuildLinks = () => {
    const bright = emptyLinkTube();
    const dim = emptyLinkTube();
    const bundleBright = emptyLinkTube();
    const bundleDim = emptyLinkTube();
    for (const link of linkDraw) {
      const outside = lensLinks.has(link.id);
      const involved = !outside && highlighted.size > 0
        ? highlighted.has(link.local) && highlighted.has(link.remote)
        : !outside && (!selectedId || link.local === selectedId || link.remote === selectedId);
      const dest = link.bundled ? (involved ? bundleBright : bundleDim) : involved ? bright : dim;
      appendLinkTube(dest, link.curve, linkRadius, link.phase, detail ? 8 : 5);
    }
    writeMesh(lines.focus, bright);
    writeMesh(lines.dim, dim);
    writeMesh(lines.bundle, bundleBright);
    writeMesh(lines.dimBundle, bundleDim);
    redrawShadows();
  };
  const resize = (): boolean => {
    const parent = canvas.parentElement;
    const size = drawingBufferSize(parent?.clientWidth ?? 0, parent?.clientHeight ?? 0);
    if (!size) return false;
    renderer.setPixelRatio(drawingPixelRatio(size.width, size.height, window.devicePixelRatio || 1));
    renderer.setSize(size.width, size.height, false);
    paneHeight = size.height;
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
    if (item.label.width !== size.width || item.label.height !== size.height) {
      // The card's texture keeps the size it was first drawn at. Without a new one, a shorter
      // name is drawn over what is left of the longer one.
      item.texture.dispose();
      item.label.width = size.width;
      item.label.height = size.height;
    }
    paintLabel(item.label, size, ink, card, labelLine, item.texture, item.color);
    const scale = labelSpriteScale(size, presenting ? 0.48 : 0.36);
    item.sprite.scale.set(scale.x, scale.y, scale.z);
    item.card = { x: scale.x, y: scale.y };
    item.sprite.visible = labelsOn && (full || item.labelVisible);
  };
  const repaintLabels = (ink: string, card: string) => {
    for (const id of meshes.keys()) paintNode(id, ink, card, id === hoverId);
  };
  /**
   * How each device looks now. A lens dims what it leaves out, a trace fades what is off
   * the path, and a selection quiets the rest. The accent marks the chosen, the traced,
   * and the one under the pointer.
   */
  const dress = () => {
    const beside = new Set(linkDraw.flatMap((link) => (link.local === selectedId ? [link.remote] : link.remote === selectedId ? [link.local] : [])));
    for (const [id, item] of meshes) {
      const chosen = Boolean(selectedId) && id === selectedId;
      const traced = highlighted.has(id);
      const hot = chosen || traced || id === hoverId;
      const outside = lensDevices.has(id);
      const quiet = highlighted.size > 0 ? (traced ? 1 : 0.4) : selectedId && !chosen && !beside.has(id) ? 0.5 : 1;
      const opacity = outside ? LENS_DIM_OPACITY : quiet * (item.unknown ? 0.6 : 1);
      const skin = skinFor(item.color, hot);
      item.material.map = skin.map;
      item.material.emissiveMap = skin.light;
      item.material.emissiveIntensity = chosen || traced ? 1 : hot ? 0.8 : 0.9;
      item.material.opacity = opacity;
      if (item.material.transparent !== opacity < 1) {
        item.material.transparent = opacity < 1;
        item.material.needsUpdate = true;
      }
      item.pad.color = new THREE.Color(hot ? theme.accent : item.color);
      item.pad.opacity = (hot ? 0.75 : theme.dark ? 0.42 : 0.34) * (outside ? LENS_DIM_OPACITY : quiet);
      item.sprite.material.opacity = outside ? LENS_DIM_LABEL_OPACITY : 1;
      item.grow = item.size * (chosen ? CHOSEN_SCALE : 1);
    }
  };
  /** Ease a chosen device up to size, and the last one back down. */
  const growDevices = (seconds: number) => {
    const part = still ? 1 : 1 - Math.exp(-seconds * 12);
    let changed = false;
    for (const item of meshes.values()) {
      const gap = item.grow - item.mesh.scale.x;
      if (gap === 0) continue;
      const size = Math.abs(gap) < 0.002 ? item.grow : item.mesh.scale.x + gap * part;
      item.mesh.scale.set(size, size, size);
      changed = true;
    }
    if (changed) redrawShadows();
  };
  const showPulses = () => {
    for (const { material } of [lines.focus, lines.bundle]) material.uniforms.uPulse.value = pulses && !still ? 1 : 0;
  };
  const arrangeLabels = () => {
    placeLabelHeights(meshes, selectedId, labelsOn);
    settleLabels(view.yaw, view.pitch);
  };
  const revealHover = () => {
    if (hoverId) paintNode(hoverId, labelInk, labelCard, true);
  };
  const refreshFit = () => {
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
  };
  const scaleLabels = () => {
    repaintLabels(labelInk, labelCard);
    arrangeLabels();
    revealHover();
    refreshFit();
  };
  resize();
  setLights();
  shadowMaterial.opacity = theme.dark ? 0.5 : 0.2;
  paintFloor();
  scaleLabels();
  dress();
  rebuildLinks();
  lookFrom(FIT_YAW, FIT_PITCH);
  snap();

  // A right-click menu waits for the button to come up, because some systems report it on the way down.
  let menuAsked = false;
  const onPointerDown = (event: PointerEvent) => {
    dragging = true;
    dragged = false;
    menuAsked = event.button === 2;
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
    canvas.style.cursor = "";
    dress();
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
      moved = true;
      goal.x -= dx * 0.01;
      goal.y += dy * 0.01;
    } else {
      moved = true;
      goal.yaw -= dx * 0.008;
      // The floor is solid, so the camera stays above it.
      goal.pitch = Math.max(0.04, Math.min(1.5, goal.pitch + dy * 0.008));
    }
    snap();
  };
  const onPointerUp = (event: PointerEvent) => {
    dragging = false;
    panning = false;
    if (!menuAsked) return;
    menuAsked = false;
    if (dragged) return;
    const device = pointerHit(event);
    const link = device ? "" : linkHit(event);
    if (device || link) onMenu?.(device ? { device } : { link }, { x: event.clientX, y: event.clientY });
    // A click can follow the press, and it should not also choose the device.
    dragged = true;
  };
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    // Ctrl-click on a Mac and a long press on a touch screen report only this event.
    if (dragging) menuAsked = true;
  };
  const zoomBy = (factor: number) => {
    if (!Number.isFinite(factor) || factor <= 0) return;
    goal.distance = Math.max(fitLimits.minDistance, Math.min(fitLimits.maxDistance, goal.distance / factor));
    moved = true;
    pausedUntil = performance.now() + 4000;
  };
  const panBy = (x: number, y: number) => {
    const scale = goal.distance * 0.002;
    goal.x += x * scale;
    goal.y -= y * scale;
    moved = true;
    pausedUntil = performance.now() + 4000;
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
  const linkHit = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const spot = new THREE.Vector3();
    return nearestLink(
      linkDraw.map((link) => ({
        id: link.id,
        points: link.curve.map(({ x, y, z }) => {
          spot.set(x, y, z).project(camera);
          return { x: ((spot.x + 1) / 2) * rect.width, y: ((1 - spot.y) / 2) * rect.height };
        }),
      })),
      point,
    );
  };
  hoverFromPointer = (event) => {
    const id = pointerHit(event);
    if (id === hoverId) return;
    const previous = hoverId;
    hoverId = id;
    if (previous) paintNode(previous, labelInk, labelCard, false);
    if (hoverId) paintNode(hoverId, labelInk, labelCard, true);
    canvas.style.cursor = hoverId ? "pointer" : "";
    dress();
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
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("webglcontextlost", onLost);

  let frame = 0;
  let last = performance.now();
  let nextBlink = 0;
  const tick = () => {
    const now = performance.now();
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (auto && now > pausedUntil && !dragging) goal.yaw += seconds * 0.18;
    glide(seconds);
    growDevices(seconds);
    if (selectRing.visible && !still) selectRing.rotation.y += seconds * 0.7;
    if (pulses && !still) {
      for (const { material } of Object.values(lines)) material.uniforms.uTime.value = now / 1000;
      if (now > nextBlink) {
        nextBlink = now + 170;
        for (const skin of skins.values()) skin.blink([Math.random() < 0.25 ? 0.25 : 1, Math.random() < 0.45 ? 0.15 : 1, Math.random() < 0.08 ? 0.3 : 0.9]);
      }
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
      if (presenting === on) return;
      presenting = on;
      scaleLabels();
      // The pane changes shape with the toolbar, so frame it again once it has its new size.
      cancelAnimationFrame(reframe);
      reframe = requestAnimationFrame(() => {
        if (opened && resize() && !moved) lookFrom(goal.yaw, goal.pitch);
      });
    },
    setShowLabels: (on) => {
      labelsOn = on;
      arrangeLabels();
      revealHover();
      refreshFit();
    },
    setShowPorts: (on) => {
      for (const sprite of portSprites) sprite.visible = on;
    },
    setPulses: (on) => {
      pulses = on;
      if (!on) for (const skin of skins.values()) skin.blink([1, 1, 1]);
      showPulses();
    },
    setShortNames: (on) => {
      shortNames = on;
      repaintLabels(labelInk, labelCard);
      arrangeLabels();
      revealHover();
      refreshFit();
    },
    setSelection: (id) => {
      selectedId = id;
      const chosen = id ? meshes.get(id) : undefined;
      selectRing.visible = Boolean(chosen);
      if (chosen) {
        selectRing.position.set(chosen.point.x, FLOOR_Y + 0.006, chosen.point.z);
        selectRing.scale.set(chosen.size, 1, chosen.size);
      }
      dress();
      arrangeLabels();
      revealHover();
      rebuildLinks();
      refreshFit();
    },
    setHighlight: (ids) => {
      highlighted = new Set(ids);
      dress();
      rebuildLinks();
    },
    setDimmed: (devices, links) => {
      lensDevices = new Set(devices);
      lensLinks = new Set(links);
      dress();
      rebuildLinks();
    },
    setTopView: () => lookFrom(0, 1.5),
    setColors: (background, line, ink, card, nextNodes) => {
      scene.background = new THREE.Color(background);
      theme = readTheme();
      setLights();
      shadowMaterial.opacity = theme.dark ? 0.5 : 0.2;
      paintFloor();
      const bundle = usedThemeColor(TOPO_BUNDLE_VAR);
      for (const [{ material }, color] of [[lines.focus, line], [lines.dim, line], [lines.bundle, bundle], [lines.dimBundle, bundle]] as const) {
        material.uniforms.uColor.value = new THREE.Color(color);
        material.uniforms.uFlow.value = new THREE.Color(mixColors(color, theme.tint, theme.dark ? 0.3 : 0.5));
      }
      sourceMaterial.color = new THREE.Color(usedThemeColor("--topo-source"));
      selectMaterial.color = new THREE.Color(theme.accent);
      labelInk = ink;
      labelCard = card;
      labelLine = usedThemeColor(TOPO_CARD_LINE_VAR);
      for (const node of nextNodes) {
        const item = meshes.get(node.id);
        if (!item) continue;
        item.name = node.name;
        item.color = node.color;
      }
      const old = skins;
      skins = new Map();
      dress();
      for (const skin of old.values()) skin.dispose();
      repaintLabels(ink, card);
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(reframe);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.style.cursor = "";
      for (const item of trash) item.dispose();
      for (const skin of skins.values()) skin.dispose();
      renderer.dispose();
    },
  };
}

type SceneTheme = SkinTheme & { lamp: string };

/** The colours the models, lights, and floor are mixed from. All of them come from the app theme. */
function readTheme(): SceneTheme {
  const ink = usedThemeColor("--ink");
  const page = usedThemeColor("--bg");
  const dark = relativeLuminance(page) < 0.2;
  return {
    dark,
    shade: dark ? page : ink,
    tint: dark ? ink : usedThemeColor("--bg-elevated"),
    lamp: dark ? ink : usedThemeColor("--bg-elevated"),
    accent: usedThemeColor("--accent"),
    ledA: usedThemeColor("--topo-switch"),
    ledB: usedThemeColor(TOPO_LINK_VAR),
    ledC: usedThemeColor("--topo-firewall"),
  };
}

/** The link tube swells and brightens where a light passes, then trails off behind it. */
const LINK_VERTEX = `
attribute vec2 flow;
uniform float uRadius;
uniform float uTime;
uniform float uPulse;
varying float vGlow;
varying vec3 vFacing;
varying vec3 vToEye;
void main() {
  float head = fract(uTime * 0.38 + flow.y) * 1.35;
  float behind = head - flow.x;
  vGlow = uPulse * (behind >= 0.0 ? exp(-behind * 11.0) : exp(behind * 70.0));
  vec3 at = position + normal * uRadius * vGlow * 0.75;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  vFacing = normalMatrix * normal;
  vToEye = -seen.xyz;
  gl_Position = projectionMatrix * seen;
}`;

/** Light from the eye, not from a lamp, so a link is the same colour from every angle. */
const LINK_FRAGMENT = `
uniform vec3 uColor;
uniform vec3 uFlow;
uniform float uOpacity;
varying float vGlow;
varying vec3 vFacing;
varying vec3 vToEye;
void main() {
  float round = abs(dot(normalize(vFacing), normalize(vToEye)));
  vec3 cable = uColor * mix(0.72, 1.0, smoothstep(0.0, 0.7, round));
  gl_FragColor = vec4(mix(cable, uFlow, clamp(vGlow, 0.0, 1.0)), uOpacity);
  #include <colorspace_fragment>
}`;

/** A soft disc with fine rings, fading out before its edge. */
function drawFloor(canvas: HTMLCanvasElement, floor: string, line: string, dark: boolean): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  const size = canvas.width;
  const middle = size / 2;
  context.clearRect(0, 0, size, size);
  context.globalCompositeOperation = "source-over";
  context.fillStyle = floor;
  context.fillRect(0, 0, size, size);
  context.strokeStyle = line;
  context.lineWidth = 2;
  for (let ring = 1; ring <= 6; ring += 1) {
    context.globalAlpha = ring % 2 === 0 ? 0.95 : 0.5;
    context.beginPath();
    context.arc(middle, middle, (middle * ring) / 6.4, 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = 0.4;
  for (let spoke = 0; spoke < 24; spoke += 1) {
    const angle = (spoke / 24) * Math.PI * 2;
    context.beginPath();
    context.moveTo(middle + Math.cos(angle) * middle * 0.31, middle + Math.sin(angle) * middle * 0.31);
    context.lineTo(middle + Math.cos(angle) * middle, middle + Math.sin(angle) * middle);
    context.stroke();
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = "destination-in";
  const fade = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
  fade.addColorStop(0, "rgba(0, 0, 0, 1)");
  fade.addColorStop(0.55, `rgba(0, 0, 0, ${dark ? 0.8 : 0.75})`);
  fade.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = fade;
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = "source-over";
}

/** A white dot that fades to nothing. The material gives it a colour. */
function softDot(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255, 255, 255, 1)");
  fade.addColorStop(0.45, "rgba(255, 255, 255, 0.55)");
  fade.addColorStop(1, "rgba(255, 255, 255, 0)");
  context.fillStyle = fade;
  context.fillRect(0, 0, 128, 128);
  return canvas;
}

function paintLabel(
  canvas: HTMLCanvasElement,
  size: LabelSize,
  ink: string,
  card: string,
  border: string,
  texture: { needsUpdate: boolean },
  mark = "",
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
  if (mark) {
    // A strip in the device's own colour down the left edge.
    context.save();
    context.clip();
    context.fillStyle = mark;
    context.fillRect(2, 2, 6, size.cssHeight - 4);
    context.restore();
  }
  context.strokeStyle = border;
  context.lineWidth = 1.5;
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

function labelSprite(THREE: typeof import("three"), name: string, ink: string, card: string, labelCount: number, mark = "") {
  const size = labelSize(name, window.devicePixelRatio || 1, labelCount);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  paintLabel(canvas, size, ink, card, usedThemeColor(TOPO_CARD_LINE_VAR), texture, mark);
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
      sprite: { position: { set: (x: number, y: number, z: number) => void }; visible: boolean };
      point: { x: number; y: number; z: number };
      labelY: number;
      labelSpot: { x: number; z: number };
      card: { x: number; y: number };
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
      halfWidth: Math.max(item.card.x / 2, 0.2),
      halfHeight: Math.max(item.card.y / 2, 0.12),
      priority: id === selected ? 4 : 0,
    })),
    { x: cx / count, z: cz / count },
  );
  for (const [id, item] of items) {
    const spot = placed.get(id) ?? { x: item.point.x, z: item.point.z, y: 0, visible: true, leader: false };
    item.labelVisible = spot.visible || id === selected;
    item.sprite.visible = labelsOn && item.labelVisible;
    item.labelSpot = { x: spot.x, z: spot.z };
    item.sprite.position.set(spot.x, item.labelY, spot.z);
  }
}

