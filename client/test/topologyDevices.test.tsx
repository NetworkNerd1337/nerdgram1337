/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { describe, expect, it } from "vitest";
import { appendLinkTube, emptyLinkTube } from "../src/topology/beams";
import { DeviceMark, DeviceSwatch } from "../src/topology/DeviceMark";
import { deviceGeometries, linkSocket, SHAPE_SIZE, skinColors, type SkinTheme } from "../src/topology/devices";
import { FIT_FOV_DEG, FIT_PITCH, FIT_YAW, framingDistance } from "../src/topology/layout";
import { contrastRatio, deviceShape, mixColors, type DeviceShape } from "../src/topology/look";

const SHAPES: DeviceShape[] = ["router", "switch", "firewall", "ap", "phone", "server", "other", "cloud", "port"];

describe("topology device models", () => {
  it("builds every shape as one geometry standing on the floor", () => {
    for (const detail of [true, false]) {
      const models = deviceGeometries(THREE, RoundedBoxGeometry, SHAPES, detail);
      for (const shape of SHAPES) {
        const position = models.get(shape)!.getAttribute("position").array;
        expect(position.length, shape).toBeGreaterThan(300);
        let low = Infinity;
        let high = -Infinity;
        let wide = 0;
        for (let index = 0; index < position.length; index += 3) {
          expect(Number.isFinite(position[index])).toBe(true);
          low = Math.min(low, position[index + 1]!);
          high = Math.max(high, position[index + 1]!);
          wide = Math.max(wide, Math.abs(position[index]!));
        }
        expect(low, `${shape} floor`).toBeGreaterThan(-0.05);
        expect(low, `${shape} floor`).toBeLessThan(0.05);
        expect(Math.abs(high - SHAPE_SIZE[shape].top), `${shape} top`).toBeLessThan(0.21);
        // Neighbors on a ring are 1.7 apart.
        expect(wide, `${shape} width`).toBeLessThan(0.6);
        for (const at of models.get(shape)!.getAttribute("uv").array) expect(at > 0 && at < 1).toBe(true);
      }
    }
  });

  it("uses fewer triangles for a long neighbor list", () => {
    const full = deviceGeometries(THREE, RoundedBoxGeometry, ["switch"], true).get("switch")!;
    const plain = deviceGeometries(THREE, RoundedBoxGeometry, ["switch"], false).get("switch")!;
    expect(plain.getAttribute("position").array.length).toBeLessThan(full.getAttribute("position").array.length / 3);
  });

  it("gives the upstream cloud and switch ports their own shape", () => {
    expect(deviceShape("other", "upstream", "External and default routes")).toBe("cloud");
    expect(deviceShape("other", "sw1", "Port")).toBe("port");
    expect(deviceShape("other", "sw1", "Uplink")).toBe("port");
    expect(deviceShape("other", "upstream", "Camera")).toBe("other");
    expect(deviceShape("router", "upstream", "Router")).toBe("router");
  });

  it("plugs a link into the side that faces the other end", () => {
    const at = { x: 2, y: 0, z: 0 };
    const right = linkSocket("switch", at, 1, 0, 5, 0);
    expect(right.x).toBeCloseTo(2 + 0.49 * 0.94, 3);
    expect(right.z).toBeCloseTo(0, 6);
    expect(right.y).toBe(SHAPE_SIZE.switch.link);
    const front = linkSocket("switch", at, 1, 0, 0, 5);
    expect(front.z).toBeCloseTo(0.26 * 0.94, 3);
    // A quarter turn swaps width and depth.
    expect(linkSocket("switch", at, 1, Math.PI / 2, 5, 0).x).toBeCloseTo(2 + 0.26 * 0.94, 3);
    // Parallel links sit beside each other, and a link to the same spot stays finite.
    expect(linkSocket("switch", at, 1, 0, 5, 0, 0.1).z).toBeCloseTo(0.1, 6);
    expect(linkSocket("switch", at, 1, 0, 0, 0).x).toBe(2);
  });

  it("keeps the ports readable on the front panel in light and dark", () => {
    const light: SkinTheme = { shade: "#1c2420", tint: "#ffffff", ledA: "#2a6a4a", ledB: "#1f6a78", ledC: "#8a5a12", accent: "#2f6f8f", dark: false };
    const dark: SkinTheme = { shade: "#0f141b", tint: "#e8eef6", ledA: "#7fcaa0", ledB: "#7ec4c4", ledC: "#e0c060", accent: "#8ab4f8", dark: true };
    for (const [theme, color] of [[light, "#2a6a4a"], [dark, "#7fcaa0"]] as const) {
      const colors = skinColors(color, theme, false);
      expect(contrastRatio(colors.metal, colors.face)).toBeGreaterThan(3);
      expect(contrastRatio(colors.glow, colors.face)).toBeGreaterThan(3);
      expect(skinColors(color, theme, true).glow).not.toBe(colors.glow);
    }
    expect(mixColors("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixColors("nonsense", "#ffffff", 0.5)).toBe("nonsense");
  });
});

describe("topology links and framing", () => {
  it("draws a round tube that keeps its radius and runs from 0 to 1", () => {
    const tube = emptyLinkTube();
    const curve = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0.5, z: 0 }, { x: 2, y: 0, z: 1 }];
    appendLinkTube(tube, curve, 0.1, 0.25, 6);
    expect(tube.positions).toHaveLength(2 * 6 * 6 * 3);
    expect(tube.normals).toHaveLength(tube.positions.length);
    for (let point = 0; point < tube.positions.length / 3; point += 1) {
      const along = tube.flow[point * 2]!;
      const center = curve[along * 2]!;
      const away = Math.hypot(tube.positions[point * 3]! - center.x, tube.positions[point * 3 + 1]! - center.y, tube.positions[point * 3 + 2]! - center.z);
      expect(away).toBeCloseTo(0.1, 6);
      expect(tube.flow[point * 2 + 1]).toBe(0.25);
    }
    // A link straight up, and one with a single point, stay finite.
    appendLinkTube(tube, [{ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }], 0.1);
    appendLinkTube(tube, [{ x: 0, y: 0, z: 0 }], 0.1);
    expect(tube.positions.every(Number.isFinite)).toBe(true);
  });

  it("frames every point in a wide pane and in a tall one", () => {
    const points = [{ x: 5, y: 0, z: 0 }, { x: -5, y: 0.5, z: 2 }, { x: 0, y: 0, z: 5 }];
    const target = { x: 0, y: 0, z: 0 };
    for (const aspect of [1.6, 0.6]) {
      const distance = framingDistance(points, target, FIT_YAW, FIT_PITCH, aspect);
      const camera = new THREE.PerspectiveCamera(FIT_FOV_DEG, aspect, 0.01, 1000) as unknown as InstanceType<typeof THREE.PerspectiveCamera> & {
        updateMatrixWorld: () => void;
      };
      camera.position.set(distance * Math.cos(FIT_PITCH) * Math.sin(FIT_YAW), distance * Math.sin(FIT_PITCH), distance * Math.cos(FIT_PITCH) * Math.cos(FIT_YAW));
      camera.lookAt(new THREE.Vector3(0, 0, 0));
      camera.updateMatrixWorld();
      for (const point of points) {
        const seen = new THREE.Vector3(point.x, point.y, point.z) as unknown as { project: (from: unknown) => { x: number; y: number } };
        const { x, y } = seen.project(camera);
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(0.901);
      }
    }
  });
});

describe("topology 2-D marks", () => {
  it("draws each shape with theme colours only, and marks its state", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    for (const shape of SHAPES) {
      act(() =>
        root.render(
          <svg>
            <DeviceMark shape={shape} role="switch" source selected hot={false} unknown={shape === "router"} traced />
            <foreignObject>
              <DeviceSwatch shape={shape} role="switch" />
            </foreignObject>
          </svg>,
        ),
      );
      const node = host.querySelector(".topology-node");
      expect(node?.getAttribute("class")).toContain("is-selected");
      expect(node?.getAttribute("class")).toContain("is-traced");
      expect(node?.classList.contains("is-unknown")).toBe(shape === "router");
      expect(host.querySelector(".topology-source")).toBeTruthy();
      expect(host.querySelector(".topology-front")?.childElementCount).toBeGreaterThan(1);
      expect(host.querySelector<HTMLElement>(".topology-swatch")?.style.background).toContain("var(--topo-switch)");
      expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|NaN|undefined/i);
    }
    act(() => root.unmount());
  });
});
