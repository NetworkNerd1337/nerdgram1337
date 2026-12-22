/**
 * 3-D link geometry and the colour it keeps as the camera orbits.
 * A flat ribbon is edge-on from the far side and, while it is transparent,
 * the floor is sorted on top of that side and washes the theme colour out.
 * A round tube stays face-on from every yaw, and it is drawn after the floor.
 */

export type Rgb = { r: number; g: number; b: number };

/** Floor and ring. They may stay soft. Links draw later so they are not tinted. */
export const FLOOR_RENDER_ORDER = 0;
export const LINK_RENDER_ORDER = 3;

type Point = { x: number; y: number; z: number };

/** Triangles for the tubes, ready for buffer attributes. */
export type LinkTube = {
  /** Points on the surface. */
  positions: number[];
  /** Which way each point faces, so the shader can swell the tube under a light. */
  normals: number[];
  /** How far along the link each point is, 0 to 1, then the link's own head start. */
  flow: number[];
};

export function emptyLinkTube(): LinkTube {
  return { positions: [], normals: [], flow: [] };
}

/** Round tube along the curve. Each segment has a face toward the camera at every yaw. */
export function appendLinkTube(out: LinkTube, curve: readonly Point[], radius: number, phase = 0, sides = 8): void {
  const last = curve.length - 1;
  if (last < 1) return;
  const rings = curve.map((point, index) => {
    const from = curve[Math.max(0, index - 1)]!;
    const to = curve[Math.min(last, index + 1)]!;
    const tx = to.x - from.x;
    const ty = to.y - from.y;
    const tz = to.z - from.z;
    const flat = Math.hypot(tx, tz) || 1;
    const length = Math.hypot(tx, ty, tz) || 1;
    // Two directions across the link: one level with the floor, one up and away from it.
    const side = { x: -tz / flat, y: 0, z: tx / flat };
    const up = { x: (-ty * tx) / (flat * length), y: flat / length, z: (-ty * tz) / (flat * length) };
    return Array.from({ length: sides }, (_, step) => {
      const angle = (step / sides) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const normal = { x: side.x * c + up.x * s, y: side.y * c + up.y * s, z: side.z * c + up.z * s };
      return {
        normal,
        point: { x: point.x + normal.x * radius, y: point.y + normal.y * radius, z: point.z + normal.z * radius },
        along: index / last,
      };
    });
  });
  for (let index = 1; index < rings.length; index += 1) {
    const from = rings[index - 1]!;
    const to = rings[index]!;
    for (let step = 0; step < sides; step += 1) {
      const next = (step + 1) % sides;
      for (const corner of [from[step]!, from[next]!, to[step]!, from[next]!, to[next]!, to[step]!]) {
        out.positions.push(corner.point.x, corner.point.y, corner.point.z);
        out.normals.push(corner.normal.x, corner.normal.y, corner.normal.z);
        out.flow.push(corner.along, phase);
      }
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
