import { boundsOf, layoutTopology } from "./layout";

export type SceneNode = { id: string; name: string; color: string; source: boolean };
export type SceneLink = { localDevice: string; remoteDevice: string; offset: number };

export type SceneHandle = {
  resize: () => void;
  fit: () => void;
  setAutoRotate: (on: boolean) => void;
  setPresentation: (on: boolean) => void;
  setColors: (background: string, line: string, nodes: SceneNode[]) => void;
  dispose: () => void;
};

export async function mountTopologyScene(
  canvas: HTMLCanvasElement,
  nodes: SceneNode[],
  links: SceneLink[],
  onPick: (id: string) => void,
): Promise<SceneHandle> {
  const THREE = await import("three");
  const probe = document.createElement("canvas").getContext("webgl");
  if (!probe) throw new Error("WebGL is not available");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  const positions = layoutTopology(nodes, links);
  const bounds = boundsOf(positions.values());
  const meshes = new Map<string, { mesh: InstanceType<typeof THREE.Mesh>; sprite: InstanceType<typeof THREE.Sprite> }>();
  const geometry = new THREE.SphereGeometry(0.18, 18, 14);
  const sourceGeometry = new THREE.SphereGeometry(0.24, 20, 16);
  for (const node of nodes) {
    const point = positions.get(node.id) ?? { x: 0, y: 0, z: 0 };
    const material = new THREE.MeshBasicMaterial({ color: node.color });
    const mesh = new THREE.Mesh(node.source ? sourceGeometry : geometry, material);
    mesh.position.set(point.x, point.y, point.z);
    mesh.userData = { id: node.id };
    const sprite = labelSprite(THREE, node.name, node.color);
    sprite.position.set(point.x, point.y + 0.38, point.z);
    sprite.userData = { id: node.id };
    scene.add(mesh);
    scene.add(sprite);
    meshes.set(node.id, { mesh, sprite });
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
    });
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ color: "#888888" });
  scene.add(new THREE.LineSegments(lineGeometry, lineMaterial));

  let auto = false;
  let presenting = false;
  let yaw = 0.6;
  let pitch = 0.35;
  let distance = bounds.radius * 3.2;
  let dragging = false;
  let panning = false;
  let lastX = 0;
  let lastY = 0;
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
    distance = Math.max(bounds.radius * 3.2, 2.4);
    yaw = 0.6;
    pitch = 0.35;
    target.set(bounds.cx, bounds.cy, bounds.cz);
    placeCamera();
  };
  const resize = () => {
    const parent = canvas.parentElement;
    const width = parent?.clientWidth || canvas.clientWidth || 800;
    const height = parent?.clientHeight || canvas.clientHeight || 600;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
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
    panning = event.shiftKey || event.button === 2;
    lastX = event.clientX;
    lastY = event.clientY;
    pausedUntil = performance.now() + 4000;
    canvas.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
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
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    distance = Math.max(1.2, Math.min(80, distance * (event.deltaY > 0 ? 1.08 : 0.92)));
    pausedUntil = performance.now() + 4000;
    placeCamera();
  };
  const onClick = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    let best: { id: string; score: number } | null = null;
    for (const [id, item] of meshes) {
      const vector = item.mesh.position.clone();
      vector.y += 0;
      const projected = vector.clone();
      projected.sub(camera.position);
      const forward = target.clone().sub(camera.position).normalize();
      const depth = projected.x * forward.x + projected.y * forward.y + projected.z * forward.z;
      if (depth <= 0) continue;
      const score = Math.hypot(x, y);
      if (!best || score < best.score) best = { id, score };
    }
    if (best && best.score < 1.4) onPick(best.id);
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  let frame = 0;
  const tick = () => {
    if (auto && performance.now() > pausedUntil && !dragging) {
      yaw += 0.003;
      placeCamera();
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  };
  tick();

  return {
    resize,
    fit,
    setAutoRotate: (on) => {
      auto = on;
    },
    setPresentation: (on) => {
      presenting = on;
      scaleLabels();
    },
    setColors: (background, line, nextNodes) => {
      scene.background = new THREE.Color(background);
      lineMaterial.color = new THREE.Color(line);
      for (const node of nextNodes) {
        const item = meshes.get(node.id);
        const material = item?.mesh.material;
        if (material instanceof THREE.MeshBasicMaterial) material.color = new THREE.Color(node.color);
      }
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("click", onClick);
      renderer.dispose();
    },
  };
}

function labelSprite(THREE: typeof import("three"), name: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = color;
    context.font = "600 28px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(name.slice(0, 28), 128, 32);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.6, 0.45, 1);
  return sprite;
}

