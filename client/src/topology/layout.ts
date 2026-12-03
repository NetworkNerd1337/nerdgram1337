export type Point = { x: number; y: number; z: number };

export type LayoutNode = { id: string; source?: boolean };

export type LayoutEdge = { localDevice: string; remoteDevice: string };

function hash(value: string): number {
  let h = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    h = Math.imul(h ^ value.charCodeAt(index), 16777619);
  }
  return h >>> 0;
}

/** Seeded force layout. The same ids always land in the same places. */
export function layoutTopology(nodes: readonly LayoutNode[], edges: readonly LayoutEdge[]): Map<string, Point> {
  const positions = new Map<string, Point>();
  nodes.forEach((node, index) => {
    const seed = hash(node.id);
    const angle = ((seed % 360) * Math.PI) / 180;
    const ring = node.source ? 0.2 : 1.4 + (index % 6) * 0.45;
    positions.set(node.id, {
      x: Math.cos(angle) * ring,
      y: ((seed >>> 8) % 200) / 100 - 1,
      z: Math.sin(angle) * ring,
    });
  });
  const ids = [...positions.keys()];
  for (let step = 0; step < 40; step += 1) {
    const force = new Map<string, Point>(ids.map((id) => [id, { x: 0, y: 0, z: 0 }]));
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = positions.get(ids[i]!)!;
        const b = positions.get(ids[j]!)!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let dz = a.z - b.z;
        const dist = Math.hypot(dx, dy, dz) || 0.01;
        const push = 0.08 / dist;
        dx /= dist;
        dy /= dist;
        dz /= dist;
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
    for (const edge of edges) {
      const a = positions.get(edge.localDevice);
      const b = positions.get(edge.remoteDevice);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const pull = 0.02;
      const left = force.get(edge.localDevice);
      const right = force.get(edge.remoteDevice);
      if (!left || !right) continue;
      left.x += dx * pull;
      left.y += dy * pull;
      left.z += dz * pull;
      right.x -= dx * pull;
      right.y -= dy * pull;
      right.z -= dz * pull;
    }
    for (const id of ids) {
      const point = positions.get(id)!;
      const delta = force.get(id)!;
      point.x += delta.x;
      point.y += delta.y;
      point.z += delta.z;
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

export function boundsOf(points: Iterable<Point>): { cx: number; cy: number; cz: number; radius: number } {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let count = 0;
  for (const point of points) {
    count += 1;
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    minZ = Math.min(minZ, point.z);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
    maxZ = Math.max(maxZ, point.z);
  }
  if (count === 0) return { cx: 0, cy: 0, cz: 0, radius: 1 };
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const radius = Math.max(Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2, 1);
  return { cx, cy, cz, radius };
}
