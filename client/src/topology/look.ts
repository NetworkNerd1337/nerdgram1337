/** Visual language for the topology views. The starburst layout is not decided here. */

export type DeviceRole = "router" | "switch" | "firewall" | "ap" | "phone" | "server" | "other";

export const ROLE_ORDER: DeviceRole[] = ["router", "switch", "firewall", "ap", "phone", "server", "other"];

export const ROLE_LABEL: Record<DeviceRole, string> = {
  router: "Router",
  switch: "Switch",
  firewall: "Firewall",
  ap: "Access point",
  phone: "Phone",
  server: "Server",
  other: "Other",
};

/** Theme custom properties. No raw colours. */
export const ROLE_COLOR_VAR: Record<DeviceRole, string> = {
  router: "--topo-router",
  switch: "--topo-switch",
  firewall: "--topo-firewall",
  ap: "--topo-wlan",
  phone: "--topo-phone",
  server: "--topo-station",
  other: "--topo-other",
};

export function deviceRole(capabilityClass: string, capability: string): DeviceRole {
  const text = `${capability} ${capabilityClass}`.toLowerCase();
  if (text.includes("firewall")) return "firewall";
  if (capabilityClass === "wlan" || text.includes("access point") || text.includes("wireless") || text.includes("wlan")) return "ap";
  if (capabilityClass === "phone" || text.includes("phone")) return "phone";
  if (capabilityClass === "router" || text.includes("router")) return "router";
  if (capabilityClass === "switch" || text.includes("switch") || text.includes("bridge")) return "switch";
  if (capabilityClass === "station" || text.includes("server") || text.includes("host")) return "server";
  return "other";
}

export type Vec3 = { x: number; y: number; z: number };

/** Quadratic arc. Parallel links fan sideways so they do not sit on one line. */
export function curvePoints(a: Vec3, b: Vec3, index: number, count: number, segments = 10): Vec3[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const fan = (index - (count - 1) / 2) * Math.min(1.15, Math.max(0.55, len * 0.14));
  const lift = Math.min(Math.max(len * 0.16, 0.25), 1.6);
  const mx = (a.x + b.x) / 2 + nx * fan;
  const my = (a.y + b.y) / 2 + lift;
  const mz = (a.z + b.z) / 2 + nz * fan;
  const points: Vec3[] = [];
  const steps = Math.max(2, segments);
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const u = 1 - t;
    points.push({
      x: u * u * a.x + 2 * u * t * mx + t * t * b.x,
      y: u * u * a.y + 2 * u * t * my + t * t * b.y,
      z: u * u * a.z + 2 * u * t * mz + t * t * b.z,
    });
  }
  return points;
}

export function pointAlong(points: readonly Vec3[], t: number): Vec3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  const clamped = Math.min(1, Math.max(0, t));
  const scaled = clamped * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(scaled));
  const local = scaled - index;
  const a = points[index] ?? points[0]!;
  const b = points[index + 1] ?? a;
  return {
    x: a.x + (b.x - a.x) * local,
    y: a.y + (b.y - a.y) * local,
    z: a.z + (b.z - a.z) * local,
  };
}
