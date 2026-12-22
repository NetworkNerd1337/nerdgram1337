import { mixColors, type DeviceShape } from "./look";

type Three = typeof import("three");
type Geometry = InstanceType<Three["BufferGeometry"]>;
type RoundedBox = typeof import("three/addons/geometries/RoundedBoxGeometry.js").RoundedBoxGeometry;

/**
 * Device models for the 3-D view. Each one is a single geometry, so a device is one
 * mesh and one draw call. A part gets its colour, shine, and glow from one cell of a
 * small palette texture, so every role shares the same models and only the palette changes.
 */
const CELLS = ["body", "trim", "face", "port", "metal", "glow", "ledA", "ledB", "ledC", "screen", "soft"] as const;
type Cell = (typeof CELLS)[number];

/** Rough and metal, 0 to 1, and how much of its own colour the part gives off. */
const FINISH: Record<Cell, { rough: number; metal: number; light: number }> = {
  body: { rough: 0.36, metal: 0.42, light: 0.05 },
  trim: { rough: 0.28, metal: 0.55, light: 0.04 },
  face: { rough: 0.55, metal: 0.1, light: 0 },
  port: { rough: 0.7, metal: 0.05, light: 0 },
  metal: { rough: 0.24, metal: 0.9, light: 0 },
  glow: { rough: 0.5, metal: 0, light: 0.85 },
  ledA: { rough: 0.5, metal: 0, light: 1 },
  ledB: { rough: 0.5, metal: 0, light: 1 },
  ledC: { rough: 0.5, metal: 0, light: 1 },
  screen: { rough: 0.2, metal: 0, light: 0.6 },
  soft: { rough: 0.85, metal: 0, light: 0.18 },
};

/** Where the floor is. Every model stands on it. */
export const FLOOR_Y = -0.2;

/** Each model's height, half its width and depth, and how far up a link plugs in. All from the floor. */
export const SHAPE_SIZE: Record<DeviceShape, { top: number; link: number; halfWidth: number; halfDepth: number }> = {
  switch: { top: 0.24, link: 0.125, halfWidth: 0.49, halfDepth: 0.26 },
  router: { top: 0.42, link: 0.2, halfWidth: 0.43, halfDepth: 0.3 },
  firewall: { top: 0.34, link: 0.17, halfWidth: 0.43, halfDepth: 0.28 },
  ap: { top: 0.52, link: 0.265, halfWidth: 0.27, halfDepth: 0.27 },
  phone: { top: 0.36, link: 0.08, halfWidth: 0.24, halfDepth: 0.2 },
  server: { top: 0.84, link: 0.34, halfWidth: 0.28, halfDepth: 0.28 },
  other: { top: 0.38, link: 0.18, halfWidth: 0.29, halfDepth: 0.24 },
  cloud: { top: 0.72, link: 0.32, halfWidth: 0.34, halfDepth: 0.22 },
  port: { top: 0.36, link: 0.17, halfWidth: 0.2, halfDepth: 0.18 },
};

/**
 * Where a link meets a device's side. `dx` and `dz` point at the other end, `turn` is how the
 * device is turned, and `beside` slides the spot over, so parallel links get their own.
 */
export function linkSocket(
  shape: DeviceShape,
  at: { x: number; y: number; z: number },
  scale: number,
  turn: number,
  dx: number,
  dz: number,
  beside = 0,
): { x: number; y: number; z: number } {
  const size = SHAPE_SIZE[shape];
  const length = Math.hypot(dx, dz);
  const y = at.y + size.link * scale;
  if (length < 1e-6) return { x: at.x, y, z: at.z };
  const ux = dx / length;
  const uz = dz / length;
  // The same direction as the device sees it, then the first wall it reaches.
  const across = Math.abs(ux * Math.cos(turn) - uz * Math.sin(turn));
  const ahead = Math.abs(ux * Math.sin(turn) + uz * Math.cos(turn));
  const reach = Math.min(size.halfWidth / Math.max(across, 1e-6), size.halfDepth / Math.max(ahead, 1e-6)) * scale * 0.94;
  return { x: at.x + ux * reach - uz * beside, y, z: at.z + uz * reach + ux * beside };
}

type Place = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number };

class Model {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];

  add(part: Geometry, cell: Cell, place: Place = {}): this {
    if (place.rx) part.rotateX(place.rx);
    if (place.ry) part.rotateY(place.ry);
    if (place.rz) part.rotateZ(place.rz);
    part.translate(place.x ?? 0, place.y ?? 0, place.z ?? 0);
    const flat = part.index ? part.toNonIndexed() : part;
    const position = flat.getAttribute("position").array;
    const normal = flat.getAttribute("normal").array;
    const u = (CELLS.indexOf(cell) + 0.5) / CELLS.length;
    for (let index = 0; index < position.length; index += 1) {
      this.positions.push(position[index] ?? 0);
      this.normals.push(normal[index] ?? 0);
    }
    for (let index = 0; index < position.length / 3; index += 1) this.uvs.push(u, 0.5);
    if (flat !== part) flat.dispose();
    part.dispose();
    return this;
  }
}

/** Builds the models a scene needs. `detail` off leaves out the small parts, for a very long neighbor list. */
export function deviceGeometries(
  THREE: Three,
  Rounded: RoundedBox,
  shapes: Iterable<DeviceShape>,
  detail: boolean,
): Map<DeviceShape, Geometry> {
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const soft = (w: number, h: number, d: number, r: number) =>
    detail ? new Rounded(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
  const outline = (points: readonly (readonly [number, number])[]) => {
    const shape = new THREE.Shape();
    points.forEach(([x, y], index) => (index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
  };
  const arrow = (size: number) =>
    outline([
      [-0.5, -0.13],
      [0.1, -0.13],
      [0.1, -0.34],
      [0.5, 0],
      [0.1, 0.34],
      [0.1, 0.13],
      [-0.5, 0.13],
    ].map(([x, y]) => [(x ?? 0) * size, (y ?? 0) * size] as const));
  /** A lit arrow lying on top of a chassis. `turn` 0 points right. */
  const topArrow = (model: Model, x: number, y: number, z: number, size: number, turn: number) =>
    model.add(arrow(size).rotateX(-Math.PI / 2), "glow", { x, y, z, ry: turn });
  const feet = (model: Model, w: number, d: number) => {
    if (!detail) return;
    for (const x of [-w, w]) for (const z of [-d, d]) model.add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), "port", { x, y: 0.015, z });
  };
  /** One RJ-45 opening in a bright shell, with its status light. */
  const jack = (model: Model, x: number, y: number, z: number, led: Cell | null) => {
    if (detail) model.add(box(0.05, 0.042, 0.01), "metal", { x, y, z });
    model.add(box(0.038, 0.03, 0.014), "port", { x, y, z: z + 0.001 });
    if (led && detail) model.add(box(0.014, 0.008, 0.014), led, { x: x - 0.012, y: y + 0.028, z: z + 0.001 });
  };
  const leds: Cell[] = ["ledA", "ledB", "ledA", "ledC", "ledB", "ledA"];

  const build: Record<DeviceShape, () => Model> = {
    switch: () => {
      const model = new Model();
      feet(model, 0.38, 0.18);
      model.add(soft(0.98, 0.19, 0.52, 0.025), "body", { y: 0.125 });
      model.add(box(0.93, 0.145, 0.02), "face", { y: 0.125, z: 0.256 });
      const columns = detail ? 12 : 6;
      const step = 0.64 / columns;
      for (let column = 0; column < columns; column += 1) {
        const x = -0.42 + column * step + Math.floor(column / 4) * 0.012;
        jack(model, x, 0.152, 0.268, leds[column % leds.length]!);
        jack(model, x, 0.094, 0.268, leds[(column + 2) % leds.length]!);
      }
      for (const x of [0.3, 0.385]) for (const y of [0.152, 0.098]) {
        model.add(box(0.07, 0.036, 0.012), "metal", { x, y, z: 0.267 });
        model.add(box(0.056, 0.022, 0.014), "port", { x, y, z: 0.268 });
      }
      model.add(box(0.93, 0.012, 0.024), "glow", { y: 0.05, z: 0.257 });
      model.add(soft(0.5, 0.012, 0.3, 0.005), "face", { y: 0.221, z: 0.02 });
      topArrow(model, 0.12, 0.226, -0.05, 0.2, 0);
      topArrow(model, -0.12, 0.226, 0.09, 0.2, Math.PI);
      if (detail) {
        for (const x of [-0.505, 0.505]) model.add(box(0.03, 0.17, 0.05), "metal", { x, y: 0.125, z: 0.225 });
        for (let slot = 0; slot < 7; slot += 1) model.add(box(0.02, 0.008, 0.1), "port", { x: -0.42 + slot * 0.035, y: 0.221, z: -0.16 });
        for (const x of [-0.28, 0.28]) model.add(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 18), "port", { x, y: 0.125, z: -0.262, rx: Math.PI / 2 });
      }
      return model;
    },
    router: () => {
      const model = new Model();
      feet(model, 0.32, 0.22);
      model.add(soft(0.86, 0.36, 0.6, 0.035), "body", { y: 0.21 });
      model.add(box(0.8, 0.3, 0.02), "face", { y: 0.21, z: 0.297 });
      // Two interface cards above, the fixed ports below.
      for (const x of [-0.2, 0.2]) {
        model.add(box(0.36, 0.11, 0.022), "trim", { x, y: 0.285, z: 0.3 });
        for (let index = 0; index < 4; index += 1) jack(model, x - 0.11 + index * 0.062, 0.28, 0.314, leds[index]!);
        if (detail) model.add(box(0.03, 0.05, 0.03), "metal", { x: x + 0.15, y: 0.285, z: 0.316 });
      }
      for (let index = 0; index < 6; index += 1) jack(model, -0.32 + index * 0.066, 0.15, 0.31, leds[(index + 1) % leds.length]!);
      model.add(box(0.2, 0.05, 0.022), "screen", { x: 0.26, y: 0.15, z: 0.3 });
      model.add(box(0.8, 0.014, 0.024), "glow", { y: 0.082, z: 0.298 });
      model.add(new THREE.CylinderGeometry(0.25, 0.25, 0.014, detail ? 40 : 16), "face", { y: 0.396 });
      // In from the sides, out to the front and back: the router mark.
      topArrow(model, 0.14, 0.403, 0, 0.17, Math.PI);
      topArrow(model, -0.14, 0.403, 0, 0.17, 0);
      topArrow(model, 0, 0.403, 0.14, 0.17, -Math.PI / 2);
      topArrow(model, 0, 0.403, -0.14, 0.17, Math.PI / 2);
      if (detail) for (const x of [-0.432, 0.432]) for (let slot = 0; slot < 6; slot += 1) model.add(box(0.008, 0.2, 0.018), "port", { x, y: 0.21, z: -0.18 + slot * 0.05 });
      return model;
    },
    firewall: () => {
      const model = new Model();
      feet(model, 0.32, 0.2);
      model.add(soft(0.86, 0.28, 0.56, 0.05), "body", { y: 0.17 });
      model.add(box(0.76, 0.21, 0.02), "face", { y: 0.17, z: 0.276 });
      const shield = (size: number) =>
        outline(([[-0.42, 0.42], [0, 0.56], [0.42, 0.42], [0.4, -0.06], [0.22, -0.36], [0, -0.54], [-0.22, -0.36], [-0.4, -0.06]] as const).map(([x, y]) => [x * size, y * size] as const));
      model.add(shield(0.17), "glow", { x: -0.27, y: 0.17, z: 0.28 });
      for (let index = 0; index < 6; index += 1) jack(model, -0.09 + index * 0.066, 0.2, 0.29, leds[index]!);
      for (const x of [-0.08, 0.02, 0.12]) model.add(box(0.075, 0.03, 0.014), "metal", { x, y: 0.12, z: 0.286 });
      model.add(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 12), "ledB", { x: 0.32, y: 0.12, z: 0.288, rx: Math.PI / 2 });
      // A brick wall in light on the lid.
      model.add(soft(0.52, 0.012, 0.34, 0.005), "face", { y: 0.314 });
      const bricks: [number, number, number][] = [[-0.16, -0.1, 0.13], [0, -0.1, 0.13], [0.16, -0.1, 0.13], [-0.2, 0, 0.06], [-0.08, 0, 0.13], [0.08, 0, 0.13], [0.2, 0, 0.06], [-0.16, 0.1, 0.13], [0, 0.1, 0.13], [0.16, 0.1, 0.13]];
      for (const [x, z, w] of bricks) model.add(box(w, 0.012, 0.074), "glow", { x, y: 0.324, z });
      if (detail) for (const x of [-0.437, 0.437]) for (let fin = 0; fin < 5; fin += 1) model.add(box(0.02, 0.014, 0.4), "trim", { x, y: 0.09 + fin * 0.04 });
      return model;
    },
    ap: () => {
      const model = new Model();
      model.add(new THREE.CylinderGeometry(0.17, 0.19, 0.03, detail ? 32 : 12), "face", { y: 0.015 });
      model.add(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 12), "metal", { y: 0.13 });
      const half = 0.27;
      const r = 0.12;
      const plan = new THREE.Shape();
      plan.moveTo(-half + r, -half);
      plan.lineTo(half - r, -half);
      plan.quadraticCurveTo(half, -half, half, -half + r);
      plan.lineTo(half, half - r);
      plan.quadraticCurveTo(half, half, half - r, half);
      plan.lineTo(-half + r, half);
      plan.quadraticCurveTo(-half, half, -half, half - r);
      plan.lineTo(-half, -half + r);
      plan.quadraticCurveTo(-half, -half, -half + r, -half);
      const puck = new THREE.ExtrudeGeometry(plan, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: detail ? 4 : 1, curveSegments: detail ? 8 : 3 });
      model.add(puck, "body", { y: 0.24, rx: -Math.PI / 2 });
      // Signal arcs, lying on the lid so they read from the front and from above.
      model.add(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16), "glow", { y: 0.318, z: 0.09 });
      for (const radius of [0.08, 0.14, 0.2]) {
        model.add(new THREE.TorusGeometry(radius, 0.013, 6, detail ? 24 : 10, Math.PI / 2).rotateZ(Math.PI / 4), "glow", { y: 0.316, z: 0.09, rx: -Math.PI / 2 });
      }
      model.add(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12), "ledA", { x: 0.2, y: 0.318, z: 0.2 });
      return model;
    },
    phone: () => {
      const model = new Model();
      const tilt = 0.62;
      const deck = 0.17;
      model.add(soft(0.56, 0.06, 0.5, 0.025), "body", { y: deck, rx: tilt });
      model.add(box(0.4, 0.2, 0.05), "face", { y: 0.1, z: -0.16 });
      model.add(soft(0.5, 0.03, 0.44, 0.012), "face", { y: 0.015 });
      const on = (x: number, depth: number, lift: number): Place => ({
        x,
        y: deck + Math.cos(tilt) * lift - Math.sin(tilt) * depth,
        z: Math.sin(tilt) * lift + Math.cos(tilt) * depth,
        rx: tilt,
      });
      model.add(box(0.32, 0.012, 0.2), "port", on(0.09, -0.1, 0.031));
      model.add(box(0.29, 0.012, 0.17), "screen", on(0.09, -0.1, 0.034));
      for (let row = 0; row < 4; row += 1) for (let column = 0; column < 3; column += 1) {
        if (detail) model.add(soft(0.045, 0.016, 0.03, 0.006), "trim", on(0.03 + column * 0.062, 0.05 + row * 0.043, 0.033));
      }
      model.add(box(0.05, 0.014, 0.012), "ledA", on(0.23, 0.02, 0.034));
      model.add(soft(0.085, 0.05, 0.44, 0.022), "face", on(-0.19, 0, 0.085));
      model.add(soft(0.11, 0.07, 0.1, 0.025), "face", on(-0.19, -0.17, 0.06));
      model.add(soft(0.11, 0.07, 0.1, 0.025), "face", on(-0.19, 0.17, 0.06));
      model.add(box(0.014, 0.008, 0.26), "glow", on(-0.19, 0, 0.113));
      return model;
    },
    server: () => {
      const model = new Model();
      feet(model, 0.2, 0.2);
      model.add(soft(0.56, 0.8, 0.56, 0.03), "body", { y: 0.43 });
      model.add(box(0.49, 0.73, 0.02), "face", { y: 0.43, z: 0.276 });
      for (let unit = 0; unit < 4; unit += 1) {
        const y = 0.16 + unit * 0.18;
        model.add(box(0.45, 0.15, 0.02), "trim", { y, z: 0.282 });
        const bays = detail ? 4 : 2;
        for (let bay = 0; bay < bays; bay += 1) {
          const x = -0.17 + bay * (0.3 / bays);
          model.add(box(0.26 / bays, 0.115, 0.012), "port", { x, y, z: 0.29 });
          if (detail) model.add(box(0.05, 0.012, 0.012), "metal", { x, y: y + 0.035, z: 0.294 });
          if (detail) model.add(box(0.012, 0.012, 0.012), leds[(bay + unit) % leds.length]!, { x, y: y - 0.04, z: 0.294 });
        }
        model.add(box(0.05, 0.05, 0.014), "metal", { x: 0.17, y: y + 0.025, z: 0.288 });
        model.add(box(0.05, 0.014, 0.014), leds[unit]!, { x: 0.17, y: y - 0.04, z: 0.288 });
      }
      for (const x of [-0.235, 0.235]) model.add(box(0.012, 0.73, 0.024), "glow", { x, y: 0.43, z: 0.278 });
      if (detail) for (let slot = 0; slot < 6; slot += 1) model.add(box(0.36, 0.008, 0.02), "port", { y: 0.831, z: -0.16 + slot * 0.06 });
      return model;
    },
    other: () => {
      const model = new Model();
      feet(model, 0.2, 0.18);
      model.add(soft(0.6, 0.14, 0.5, 0.05), "body", { y: 0.1 });
      model.add(soft(0.56, 0.03, 0.46, 0.01), "glow", { y: 0.182 });
      model.add(soft(0.6, 0.17, 0.5, 0.06), "body", { y: 0.28 });
      model.add(soft(0.3, 0.012, 0.22, 0.005), "face", { y: 0.366 });
      for (const [x, cell] of [[-0.07, "ledA"], [0, "ledB"], [0.07, "ledC"]] as const) {
        model.add(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14), cell, { x, y: 0.374 });
      }
      model.add(box(0.36, 0.07, 0.02), "face", { y: 0.105, z: 0.243 });
      for (let index = 0; index < 4; index += 1) jack(model, -0.105 + index * 0.07, 0.102, 0.254, null);
      return model;
    },
    cloud: () => {
      const model = new Model();
      const puffs: [number, number, number, number][] = [[0, 0.42, 0, 0.29], [-0.3, 0.32, 0.02, 0.21], [0.31, 0.33, 0, 0.22], [-0.13, 0.32, 0.16, 0.2], [0.15, 0.31, 0.15, 0.2], [0.1, 0.33, -0.16, 0.2]];
      for (const [x, y, z, r] of puffs) model.add(new THREE.SphereGeometry(r, detail ? 28 : 12, detail ? 20 : 8), "soft", { x, y, z });
      model.add(new THREE.TorusGeometry(0.4, 0.014, 8, detail ? 56 : 20), "glow", { y: 0.05, rx: Math.PI / 2 });
      return model;
    },
    port: () => {
      const model = new Model();
      model.add(soft(0.4, 0.34, 0.36, 0.03), "body", { y: 0.17 });
      model.add(box(0.33, 0.26, 0.02), "metal", { y: 0.175, z: 0.177 });
      model.add(box(0.25, 0.15, 0.02), "port", { y: 0.17, z: 0.181 });
      model.add(box(0.11, 0.04, 0.02), "port", { y: 0.075, z: 0.181 });
      if (detail) for (let pin = 0; pin < 8; pin += 1) model.add(box(0.012, 0.045, 0.014), "metal", { x: -0.091 + pin * 0.026, y: 0.222, z: 0.187 });
      model.add(box(0.06, 0.028, 0.02), "ledA", { x: -0.115, y: 0.282, z: 0.181 });
      model.add(box(0.06, 0.028, 0.02), "ledB", { x: 0.115, y: 0.282, z: 0.181 });
      model.add(box(0.33, 0.012, 0.024), "glow", { y: 0.03, z: 0.177 });
      return model;
    },
  };

  const made = new Map<DeviceShape, Geometry>();
  for (const shape of new Set(shapes)) {
    const model = build[shape]();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(model.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(model.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(model.uvs, 2));
    made.set(shape, geometry);
  }
  return made;
}

/** Theme colours the palettes are mixed from. `shade` is the darker of the ink and the page, `tint` the lighter. */
export type SkinTheme = { shade: string; tint: string; ledA: string; ledB: string; ledC: string; accent: string; dark: boolean };

/** The colour of every part for one role colour. `hot` lights a chosen device with the accent. */
export function skinColors(color: string, theme: SkinTheme, hot: boolean): Record<Cell, string> {
  const glow = hot ? theme.accent : color;
  return {
    // On a dark page the role colours are pale, so the chassis takes some of the page to stay deep.
    body: theme.dark ? mixColors(color, theme.shade, 0.5) : mixColors(color, theme.tint, 0.86),
    trim: theme.dark ? mixColors(color, theme.shade, 0.32) : mixColors(color, theme.tint, 0.6),
    face: mixColors(color, theme.shade, 0.12),
    port: mixColors(color, theme.shade, 0.03),
    metal: mixColors(theme.tint, theme.shade, 0.72),
    glow: mixColors(glow, theme.tint, theme.dark ? 0.9 : 0.55),
    ledA: mixColors(theme.ledA, theme.tint, 0.72),
    ledB: mixColors(theme.ledB, theme.tint, 0.72),
    ledC: mixColors(theme.ledC, theme.tint, 0.72),
    screen: mixColors(glow, theme.tint, 0.42),
    soft: mixColors(color, theme.tint, theme.dark ? 0.7 : 0.3),
  };
}

const LEDS: readonly Cell[] = ["ledA", "ledB", "ledC"];

/** Palette textures for one colour, shared by every device that wears it. */
export type Skin = {
  map: InstanceType<Three["DataTexture"]>;
  light: InstanceType<Three["DataTexture"]>;
  /** Turn each group of status lights up or down, 0 to 1. */
  blink: (levels: readonly number[]) => void;
  dispose: () => void;
};

export function makeSkin(THREE: Three, color: string, theme: SkinTheme, hot: boolean): Skin {
  const colors = skinColors(color, theme, hot);
  const paint = new Uint8Array(CELLS.length * 4);
  const lit = new Uint8Array(CELLS.length * 4);
  const rgb = (cell: Cell): [number, number, number] => {
    const value = Number.parseInt(colors[cell].slice(1), 16) || 0;
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  };
  const setLight = (cell: Cell, level: number) => {
    const at = CELLS.indexOf(cell) * 4;
    lit.set([...rgb(cell).map((part) => Math.round(part * level)), 255], at);
  };
  for (const cell of CELLS) {
    paint.set([...rgb(cell), 255], CELLS.indexOf(cell) * 4);
    setLight(cell, FINISH[cell].light);
  }
  if (hot) {
    // A chosen device takes some of the accent on its chassis too, so it stands out from any angle.
    const accent = Number.parseInt(mixColors(theme.accent, theme.accent, 1).slice(1), 16) || 0;
    for (const cell of ["body", "trim"] as const) {
      lit.set([(accent >> 16) & 255, (accent >> 8) & 255, accent & 255].map((part) => Math.round(part * 0.6)), CELLS.indexOf(cell) * 4);
    }
  }
  const texture = (data: Uint8Array) => {
    const made = new THREE.DataTexture(data, CELLS.length, 1);
    made.colorSpace = THREE.SRGBColorSpace;
    made.needsUpdate = true;
    return made;
  };
  const map = texture(paint);
  const light = texture(lit);
  return {
    map,
    light,
    blink: (levels) => {
      LEDS.forEach((cell, index) => setLight(cell, levels[index] ?? 1));
      light.needsUpdate = true;
    },
    dispose: () => {
      map.dispose();
      light.dispose();
    },
  };
}

/** Rough and metal for each part. The same for every role, so one texture serves the scene. */
export function finishTexture(THREE: Three): InstanceType<Three["DataTexture"]> {
  const data = new Uint8Array(CELLS.length * 4);
  CELLS.forEach((cell, index) => {
    // Three.js reads roughness from green and metalness from blue.
    data.set([0, Math.round(FINISH[cell].rough * 255), Math.round(FINISH[cell].metal * 255), 255], index * 4);
  });
  const texture = new THREE.DataTexture(data, CELLS.length, 1);
  texture.needsUpdate = true;
  return texture;
}
