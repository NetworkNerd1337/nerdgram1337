export type Point = { x: number; y: number; z: number };

export type LayoutNode = { id: string; source?: boolean };

export type LayoutEdge = { localDevice: string; remoteDevice: string };

export type Bounds = { cx: number; cy: number; cz: number; radius: number };

const SPOKE_SPACING = 1.7;
const REPULSION_FLOOR = 0.5;
const MAX_DISPLACEMENT = 0.32;
const LAYOUT_STEPS = 36;

/** Fit pose shared by the 3-D view. Tests use the same numbers. */
export const FIT_YAW = 0.6;
export const FIT_PITCH = 0.52;
export const FIT_FOV_DEG = 50;

function hash(value: string): number {
  let h = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    h = Math.imul(h ^ value.charCodeAt(index), 16777619);
  }
  return h >>> 0;
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

function hypot3(x: number, y: number, z: number): number {
  if (!finite(x) || !finite(y) || !finite(z)) return Number.NaN;
  return Math.hypot(x, y, z);
}

/**
 * Seeded starburst, then a cooled force pass.
 * Hubs sit at the middle. Neighbors start evenly around them, so the picture
 * stays a star. Each step clamps how far a node may move, and repulsion uses
 * a distance floor so a close pair cannot throw the graph to infinity.
 * The same ids always land in the same places.
 */
export function layoutTopology(nodes: readonly LayoutNode[], edges: readonly LayoutEdge[]): Map<string, Point> {
  const positions = new Map<string, Point>();
  const hubs = nodes.filter((node) => node.source);
  const spokes = nodes.filter((node) => !node.source).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const spokeCount = spokes.length;
  const ring = Math.max(2.6, spokeCount > 0 ? (spokeCount * SPOKE_SPACING) / (2 * Math.PI) : 2.6);

  hubs.forEach((node, index) => {
    const angle = hubs.length <= 1 ? 0 : (index / hubs.length) * Math.PI * 2;
    const radius = hubs.length <= 1 ? 0 : 0.4;
    positions.set(node.id, { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius });
  });
  spokes.forEach((node, index) => {
    const seed = hash(node.id);
    const angle = (index / Math.max(spokeCount, 1)) * Math.PI * 2;
    const wobble = 1 + ((seed % 9) - 4) * 0.008;
    const y = (((seed >>> 8) % 40) - 20) / 500;
    positions.set(node.id, {
      x: Math.cos(angle) * ring * wobble,
      y,
      z: Math.sin(angle) * ring * wobble,
    });
  });

  const ids = [...positions.keys()];
  const springs: { a: string; b: string; rest: number }[] = [];
  const seen = new Set<string>();
  for (const edge of edges) {
    if (!positions.has(edge.localDevice) || !positions.has(edge.remoteDevice)) continue;
    const key = [edge.localDevice, edge.remoteDevice].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    const a = positions.get(edge.localDevice)!;
    const b = positions.get(edge.remoteDevice)!;
    const rest = hypot3(b.x - a.x, b.y - a.y, b.z - a.z);
    springs.push({ a: edge.localDevice, b: edge.remoteDevice, rest: finite(rest) && rest > 0 ? rest : ring });
  }

  for (let step = 0; step < LAYOUT_STEPS; step += 1) {
    const temperature = 1 - step / LAYOUT_STEPS;
    const force = new Map<string, Point>(ids.map((id) => [id, { x: 0, y: 0, z: 0 }]));
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = positions.get(ids[i]!)!;
        const b = positions.get(ids[j]!)!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let dz = a.z - b.z;
        const dist = hypot3(dx, dy, dz);
        if (!finite(dist)) continue;
        const limited = Math.max(dist, REPULSION_FLOOR);
        const push = (0.08 * temperature) / (limited * limited);
        dx /= limited;
        dy /= limited;
        dz /= limited;
        const left = force.get(ids[i]!)!;
        const right = force.get(ids[j]!)!;
        left.x += dx * push;
        left.y += dy * push;
        left.z += dz * push;
        right.x -= dx * push;
        right.y -= dy * push;
        right.z -= dz * push;
      }
    }
    for (const spring of springs) {
      const a = positions.get(spring.a)!;
      const b = positions.get(spring.b)!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = hypot3(dx, dy, dz);
      if (!finite(dist) || dist < 1e-4) continue;
      const pull = 0.05 * temperature * ((dist - spring.rest) / dist);
      const left = force.get(spring.a)!;
      const right = force.get(spring.b)!;
      left.x += dx * pull;
      left.y += dy * pull;
      left.z += dz * pull;
      right.x -= dx * pull;
      right.y -= dy * pull;
      right.z -= dz * pull;
    }
    const stepLimit = MAX_DISPLACEMENT * (0.25 + 0.75 * temperature);
    for (const id of ids) {
      const point = positions.get(id)!;
      const delta = force.get(id)!;
      const mag = hypot3(delta.x, delta.y, delta.z);
      if (!finite(mag) || mag === 0) continue;
      const scale = mag > stepLimit ? stepLimit / mag : 1;
      const nextX = point.x + delta.x * scale;
      const nextY = point.y + delta.y * scale;
      const nextZ = point.z + delta.z * scale;
      if (!finite(nextX) || !finite(nextY) || !finite(nextZ)) continue;
      point.x = nextX;
      point.y = nextY;
      point.z = nextZ;
    }
  }
  return positions;
}

/** Perpendicular offset so parallel 2-D links do not sit on the same line. */
export function parallelShift(
  a: { x: number; y: number },
  b: { x: number; y: number },
  index: number,
  count: number,
): { x: number; y: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const amount = (index - (count - 1) / 2) * 0.16;
  return { x: (-dy / len) * amount, y: (dx / len) * amount };
}

export function boundsOf(points: Iterable<Point>): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let count = 0;
  let finiteCount = 0;
  for (const point of points) {
    count += 1;
    if (!finite(point.x) || !finite(point.y) || !finite(point.z)) continue;
    finiteCount += 1;
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    minZ = Math.min(minZ, point.z);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
    maxZ = Math.max(maxZ, point.z);
  }
  if (count === 0) return { cx: 0, cy: 0, cz: 0, radius: 1 };
  if (finiteCount !== count) return { cx: 0, cy: 0, cz: 0, radius: Number.NaN };
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const radius = Math.max(Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2, 1);
  if (!finite(cx) || !finite(cy) || !finite(cz) || !finite(radius)) return { cx: 0, cy: 0, cz: 0, radius: Number.NaN };
  return { cx, cy, cz, radius };
}

/** False when the picture would be blank: non-finite, or far past a multiple of the node count. */
export function layoutBoundsSane(bounds: Bounds, nodeCount: number): boolean {
  if (!finite(bounds.cx) || !finite(bounds.cy) || !finite(bounds.cz) || !finite(bounds.radius)) return false;
  if (bounds.radius <= 0) return false;
  const count = finite(nodeCount) && nodeCount > 0 ? nodeCount : 1;
  return bounds.radius <= Math.max(24, count * 3);
}

export type FitCamera = {
  x: number;
  y: number;
  z: number;
  distance: number;
  minDistance: number;
  maxDistance: number;
  near: number;
  far: number;
};

/**
 * Camera that frames the real bounds, including label cards when the caller
 * puts them in the radius. The distance is just past the vertical field of
 * view, so open and Reset view do not leave a wide empty margin.
 */
export function fitCamera(bounds: Bounds): FitCamera {
  const radius = finite(bounds.radius) && bounds.radius > 0 ? bounds.radius : 1;
  const halfY = ((FIT_FOV_DEG * Math.PI) / 180) / 2;
  const distance = Math.max((radius / Math.tan(halfY)) * 1.06, 2.2);
  const minDistance = Math.max(radius * 0.35, 1.2);
  const maxDistance = Math.max(radius * 6, distance);
  const far = maxDistance + radius * 2.5;
  const near = Math.min(0.08, Math.max(far / 8000, 0.01));
  const cos = Math.cos(FIT_PITCH);
  return {
    x: bounds.cx + distance * cos * Math.sin(FIT_YAW),
    y: bounds.cy + distance * Math.sin(FIT_PITCH),
    z: bounds.cz + distance * cos * Math.cos(FIT_YAW),
    distance,
    minDistance,
    maxDistance,
    near,
    far,
  };
}

/**
 * How far back the camera sits so every point is in the pane, with a margin.
 * The starburst is flat, so this is closer than a sphere of the same radius needs.
 */
export function framingDistance(
  points: readonly Point[],
  target: Point,
  yaw: number,
  pitch: number,
  aspect: number,
  margin = 0.9,
): number {
  const tanY = Math.tan((FIT_FOV_DEG * Math.PI) / 360) * margin;
  const tanX = tanY * Math.max(aspect, 0.01);
  const back = { x: Math.cos(pitch) * Math.sin(yaw), y: Math.sin(pitch), z: Math.cos(pitch) * Math.cos(yaw) };
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = { x: -Math.sin(pitch) * Math.sin(yaw), y: Math.cos(pitch), z: -Math.sin(pitch) * Math.cos(yaw) };
  let distance = 0;
  for (const point of points) {
    const x = point.x - target.x;
    const y = point.y - target.y;
    const z = point.z - target.z;
    const near = x * back.x + y * back.y + z * back.z;
    const across = Math.abs(x * right.x + y * right.y + z * right.z);
    const tall = Math.abs(x * up.x + y * up.y + z * up.z);
    distance = Math.max(distance, near + across / tanX, near + tall / tanY);
  }
  return distance;
}

/** True when the point is inside the fit camera's frustum at 1920×1080, and in front of the far plane. */
export function pointInFrustum(point: Point, bounds: Bounds, aspect = 1920 / 1080): boolean {
  if (!finite(point.x) || !finite(point.y) || !finite(point.z)) return false;
  const camera = fitCamera(bounds);
  const lookX = bounds.cx - camera.x;
  const lookY = bounds.cy - camera.y;
  const lookZ = bounds.cz - camera.z;
  const lookLen = hypot3(lookX, lookY, lookZ);
  const toX = point.x - camera.x;
  const toY = point.y - camera.y;
  const toZ = point.z - camera.z;
  const toLen = hypot3(toX, toY, toZ);
  if (!finite(lookLen) || !finite(toLen) || lookLen <= 0 || toLen <= camera.near || toLen >= camera.far) return false;
  const dot = (lookX * toX + lookY * toY + lookZ * toZ) / (lookLen * toLen);
  if (dot <= 0) return false;
  const halfY = ((FIT_FOV_DEG * Math.PI) / 180) / 2;
  const halfX = Math.atan(Math.tan(halfY) * Math.max(aspect, 0.01));
  const angle = Math.acos(Math.min(1, Math.max(-1, dot)));
  return angle <= Math.min(halfX, halfY) + 1e-4;
}

/**
 * The 2-D picture plots x and z, recenters x, and uses a viewBox of 1.4 radii
 * around the origin. z is compared with the flattened bounds' cz, which is 0.
 */
export function pointInFlatView(point: Point, flat: Bounds): boolean {
  if (!finite(point.x) || !finite(point.z) || !finite(flat.cx) || !finite(flat.cz) || !finite(flat.radius)) return false;
  const x = point.x - flat.cx;
  const y = point.z - flat.cz;
  const half = flat.radius * 1.4;
  return Math.abs(x) <= half + 1e-6 && Math.abs(y) <= half + 1e-6;
}
