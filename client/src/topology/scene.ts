import { boundsOf, fitCamera, layoutBoundsSane, layoutTopology } from "./layout";
import { drawingBufferSize, drawingPixelRatio } from "./viewport";

export type SceneNode = { id: string; name: string; color: string; source: boolean };
export type SceneLink = {
  localDevice: string;
  remoteDevice: string;
  localPort: string;
  remotePort: string;
  offset: number;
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
  setColors: (background: string, line: string, ink: string, nodes: SceneNode[]) => void;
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
  const meshes = new Map<
    string,
    {
      mesh: InstanceType<typeof THREE.Mesh>;
      sprite: InstanceType<typeof THREE.Sprite>;
      label: HTMLCanvasElement;
      texture: InstanceType<typeof THREE.CanvasTexture>;
      name: string;
    }
  >();
  const portSprites: InstanceType<typeof THREE.Sprite>[] = [];
  const geometry = new THREE.SphereGeometry(0.18, 18, 14);
  const sourceGeometry = new THREE.SphereGeometry(0.24, 20, 16);
  for (const node of nodes) {
    const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
    const material = new THREE.MeshBasicMaterial({ color: node.color });
    const mesh = new THREE.Mesh(node.source ? sourceGeometry : geometry, material);
    mesh.position.set(point.x, point.y, point.z);
    mesh.userData = { id: node.id };
    const labeled = labelSprite(THREE, node.name, node.color);
    const sprite = labeled.sprite;
    sprite.position.set(point.x, point.y + 0.38, point.z);
    sprite.userData = { id: node.id };
    scene.add(mesh);
    scene.add(sprite);
    meshes.set(node.id, { mesh, sprite, label: labeled.canvas, texture: labeled.texture, name: node.name });
  }
  const linePositions: number[] = [];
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
      const shift = (index - (list.length - 1) / 2) * 0.12;
      linePositions.push(a.x, a.y + shift, a.z, b.x, b.y + shift, b.z);
      const port = labelSprite(THREE, `${link.localPort} – ${link.remotePort}`, "#888888");
      port.sprite.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + shift, (a.z + b.z) / 2);
      port.sprite.visible = false;
      port.sprite.scale.set(1.1, 0.32, 1);
      scene.add(port.sprite);
      portSprites.push(port.sprite);
    });
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ color: "#888888", transparent: true });
  scene.add(new THREE.LineSegments(lineGeometry, lineMaterial));

  let auto = false;
  let presenting = false;
  let pulses = false;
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
    distance = framed.distance;
    yaw = 0.6;
    pitch = 0.35;
    target.set(bounds.cx, bounds.cy, bounds.cz);
    camera.updateProjectionMatrix();
    placeCamera();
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
  const scaleLabels = () => {
    const scale = presenting ? 1.35 : 0.9;
    for (const item of meshes.values()) item.sprite.scale.set(scale * 1.6, scale * 0.45, 1);
  };
  fit();
  resize();
  scaleLabels();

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
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return;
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
    distance = Math.max(framed.minDistance, Math.min(framed.maxDistance, distance / factor));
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
  const onClick = (event: MouseEvent) => {
    if (dragged) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    const hits = raycaster.intersectObjects(
      [...meshes.values()].map((item) => item.mesh),
      false,
    );
    const id = hits[0]?.object.userData.id;
    if (id) onPick(id);
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    onError?.("The WebGL context was lost.");
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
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
      lineMaterial.opacity = 0.45 + 0.55 * Math.abs(Math.sin(performance.now() / 280));
    } else {
      lineMaterial.opacity = 1;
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
      for (const item of meshes.values()) item.sprite.visible = on;
    },
    setShowPorts: (on) => {
      for (const sprite of portSprites) sprite.visible = on;
    },
    setPulses: (on) => {
      pulses = on;
    },
    setColors: (background, line, ink, nextNodes) => {
      scene.background = new THREE.Color(background);
      lineMaterial.color = new THREE.Color(line);
      for (const node of nextNodes) {
        const item = meshes.get(node.id);
        const material = item?.mesh.material;
        if (material instanceof THREE.MeshBasicMaterial) material.color = new THREE.Color(node.color);
        if (item) paintLabel(item.label, item.name, ink, item.texture);
      }
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("webglcontextlost", onLost);
      renderer.dispose();
    },
  };
}

function paintLabel(
  canvas: HTMLCanvasElement,
  name: string,
  color: string,
  texture: { needsUpdate: boolean },
): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = color;
  context.font = "600 28px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name.slice(0, 32), 128, 32);
  texture.needsUpdate = true;
}

function labelSprite(THREE: typeof import("three"), name: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const texture = new THREE.CanvasTexture(canvas);
  paintLabel(canvas, name, color, texture);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.6, 0.45, 1);
  return { sprite, canvas, texture };
}

