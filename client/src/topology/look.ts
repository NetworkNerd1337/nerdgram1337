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
export const TOPO_LINK_VAR = "--topo-link";
export const TOPO_BUNDLE_VAR = "--topo-bundle";
export const TOPO_FLOOR_VAR = "--topo-floor";
export const TOPO_RING_VAR = "--topo-ring";
export const TOPO_CARD_VAR = "--topo-card";
export const TOPO_CARD_INK_VAR = "--topo-card-ink";
export const TOPO_CARD_LINE_VAR = "--topo-card-line";

export const ROLE_COLOR_VAR: Record<DeviceRole, string> = {
  router: "--topo-router",
  switch: "--topo-switch",
  firewall: "--topo-firewall",
  ap: "--topo-wlan",
  phone: "--topo-phone",
  server: "--topo-station",
  other: "--topo-other",
};

type Rgb = { r: number; g: number; b: number };

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

/** Parse a hex colour or an `rgb()` / `rgba()` string from a computed style. */
export function parseThemeColor(value: string): Rgb | null {
  const text = value.trim();
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(text);
  if (hex) {
    const raw = hex[1] ?? "";
    const full = raw.length === 3 ? [...raw].map((part) => part + part).join("") : raw;
    const number = Number.parseInt(full, 16);
    return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 };
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(text);
  if (!rgb) return null;
  return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
}

function rgbHex({ r, g, b }: Rgb): string {
  const part = (channel: number) => Math.round(channel).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** WCAG relative luminance for a hex or rgb colour. */
export function relativeLuminance(value: string): number {
  const rgb = parseThemeColor(value);
  if (!rgb) return 0;
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** WCAG contrast ratio. 1 is identical, 21 is black on white. */
export function contrastRatio(a: string, b: string): number {
  const left = relativeLuminance(a);
  const right = relativeLuminance(b);
  const lighter = Math.max(left, right);
  const darker = Math.min(left, right);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Follow `var(--token)` and `color-mix(in srgb, var(--a) N%, var(--b))`
 * through a map of custom properties. The browser does this for real;
 * tests use the same rules on the stylesheet.
 */
export function resolveThemeValue(value: string, tokens: Readonly<Record<string, string>>, depth = 0): string {
  if (depth > 8) return value.trim();
  const trimmed = value.trim();
  const variable = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(trimmed);
  if (variable) {
    const next = tokens[variable[1] ?? ""];
    return next ? resolveThemeValue(next, tokens, depth + 1) : trimmed;
  }
  const mix = /^color-mix\(\s*in\s+srgb\s*,\s*var\(\s*(--[a-z0-9-]+)\s*\)\s+([\d.]+)%\s*,\s*var\(\s*(--[a-z0-9-]+)\s*\)\s*\)$/i.exec(trimmed);
  if (!mix) return trimmed;
  const amount = Number(mix[2]) / 100;
  const first = parseThemeColor(resolveThemeValue(`var(${mix[1]})`, tokens, depth + 1));
  const second = parseThemeColor(resolveThemeValue(`var(${mix[3]})`, tokens, depth + 1));
  if (!first || !second || !Number.isFinite(amount)) return trimmed;
  const blend = (from: number, to: number) => from * amount + to * (1 - amount);
  return rgbHex({ r: blend(first.r, second.r), g: blend(first.g, second.g), b: blend(first.b, second.b) });
}

/** The colour a custom property actually paints, after `var()` and `color-mix`. */
export function usedThemeColor(name: string): string {
  if (typeof document === "undefined") return "";
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  document.documentElement.appendChild(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value || "";
}

export function deviceRole(capabilityClass: string, capability: string, platform = ""): DeviceRole {
  const text = `${capability} ${capabilityClass} ${platform}`.toLowerCase();
  if (capabilityClass === "firewall" || /firewall|firepower|\bftd\b|\basa\b|\basa\d/.test(text)) return "firewall";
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

/** The model a device is drawn with. A role, plus two things that are not devices. */
export type DeviceShape = DeviceRole | "cloud" | "port";

export function deviceShape(role: DeviceRole, id: string, capability: string): DeviceShape {
  if (id === "upstream" && capability.startsWith("External")) return "cloud";
  if (role === "other" && (capability === "Port" || capability === "Uplink")) return "port";
  return role;
}

/** `amount` of the first colour over the second, as hex. A colour that cannot be read gives the other one. */
export function mixColors(first: string, second: string, amount: number): string {
  const a = parseThemeColor(first);
  const b = parseThemeColor(second);
  if (!a || !b) return first || second;
  const blend = (from: number, to: number) => from * amount + to * (1 - amount);
  return rgbHex({ r: blend(a.r, b.r), g: blend(a.g, b.g), b: blend(a.b, b.b) });
}
