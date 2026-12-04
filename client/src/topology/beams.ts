/**
 * 3-D link geometry and the colour it keeps as the camera orbits.
 * A flat ribbon is edge-on from the far side and, while it is transparent,
 * the floor is sorted on top of that side and washes the theme colour out.
 * A square tube stays face-on from every yaw, and it is drawn after the floor.
 */

export type Rgb = { r: number; g: number; b: number };

/** Floor and ring. They may stay soft. Links draw later so they are not tinted. */
export const FLOOR_RENDER_ORDER = 0;
export const LINK_RENDER_ORDER = 3;
export const PULSE_RENDER_ORDER = 4;

type Point = { x: number; y: number; z: number };

/** Square tube along the curve. Each segment has a face toward the camera at every yaw. */
export function appendLinkBeam(out: number[], curve: readonly Point[], radius: number): void {
  for (let index = 1; index < curve.length; index += 1) {
    const from = curve[index - 1]!;
    const to = curve[index]!;
    const tx = to.x - from.x;
    const tz = to.z - from.z;
    const flat = Math.hypot(tx, tz) || 1;
    const side = { x: (-tz / flat) * radius, y: 0, z: (tx / flat) * radius };
    const up = { x: 0, y: radius, z: 0 };
    const corners = (point: Point): Point[] => [
      { x: point.x + side.x + up.x, y: point.y + side.y + up.y, z: point.z + side.z + up.z },
      { x: point.x - side.x + up.x, y: point.y - side.y + up.y, z: point.z - side.z + up.z },
      { x: point.x - side.x - up.x, y: point.y - side.y - up.y, z: point.z - side.z - up.z },
      { x: point.x + side.x - up.x, y: point.y + side.y - up.y, z: point.z + side.z - up.z },
    ];
    const start = corners(from);
    const end = corners(to);
    for (let face = 0; face < 4; face += 1) {
      const next = (face + 1) % 4;
      const a = start[face]!;
      const b = start[next]!;
      const c = end[face]!;
      const d = end[next]!;
      out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      out.push(b.x, b.y, b.z, d.x, d.y, d.z, c.x, c.y, c.z);
    }
  }
}

/** Camera position relative to the look-at target. Matches the scene orbit. */
export function cameraOffset(yaw: number, pitch = 0.35): Point {
  const cos = Math.cos(pitch);
  return { x: cos * Math.sin(yaw), y: Math.sin(pitch), z: cos * Math.cos(yaw) };
}

function triangleFacesCamera(
  positions: readonly number[],
  offset: number,
  camera: Point,
): boolean {
  const ax = positions[offset] ?? 0;
  const ay = positions[offset + 1] ?? 0;
  const az = positions[offset + 2] ?? 0;
  const bx = positions[offset + 3] ?? 0;
  const by = positions[offset + 4] ?? 0;
  const bz = positions[offset + 5] ?? 0;
  const cx = positions[offset + 6] ?? 0;
  const cy = positions[offset + 7] ?? 0;
  const cz = positions[offset + 8] ?? 0;
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz) || 1;
  const cam = Math.hypot(camera.x, camera.y, camera.z) || 1;
  const dot = (nx * camera.x + ny * camera.y + nz * camera.z) / (length * cam);
  // Double-sided, so either face counts. A grazing edge does not: it blends into the floor.
  return Math.abs(dot) > 0.2;
}

/** True when some face of the beam is broadside to this orbit angle, not a hairline. */
export function beamFacesCamera(positions: readonly number[], yaw: number, pitch = 0.35): boolean {
  const camera = cameraOffset(yaw, pitch);
  for (let offset = 0; offset + 8 < positions.length; offset += 9) {
    if (triangleFacesCamera(positions, offset, camera)) return true;
  }
  return false;
}

/**
 * Pixel colour for an unlit link or pulse. Lights, fog, and depth do not lerp it.
 * A culled or edge-on face leaves the floor. A face drawn after the floor keeps the token.
 */
export function sampledSurfaceColor(token: Rgb, floor: Rgb, facesCamera: boolean): Rgb {
  if (!facesCamera) return floor;
  return { r: token.r, g: token.g, b: token.b };
}

export function colorDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}
