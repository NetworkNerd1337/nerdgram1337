import { describe, expect, it } from "vitest";
import { CABLE_TEMPLATES } from "../../server/src/cableMap/templates.ts";
import { CIRCUIT_TEMPLATES } from "../../server/src/circuits/templates.ts";
import { IPPLAN_TEMPLATES } from "../../server/src/ipplans/templates.ts";
import { RACKS_TEMPLATES } from "../../server/src/racks/templates.ts";
import { RUNBOOK_TEMPLATES } from "../../server/src/runbooks/templates.ts";
import { builtinToolDocument, cableGalleryCards, toolTemplateDocument, userRacksGalleryCards } from "../src/lib/cableGallery";
import {
  THUMB_HEIGHT,
  THUMB_TONES,
  THUMB_WIDTH,
  bandwidthMbps,
  durationMinutes,
  fitText,
  phaseTone,
  rackRoleTone,
  toolThumbnail,
  type ThumbKind,
  type ThumbRect,
  type ThumbScene,
  type ThumbText,
} from "../src/lib/toolThumbnails";

const CATALOGS: { kind: ThumbKind; items: readonly { id: string; build: () => unknown }[] }[] = [
  { kind: "cable", items: CABLE_TEMPLATES },
  { kind: "circuit", items: CIRCUIT_TEMPLATES },
  { kind: "runbook", items: RUNBOOK_TEMPLATES },
  { kind: "racks", items: RACKS_TEMPLATES },
  { kind: "ipplan", items: IPPLAN_TEMPLATES },
];

function texts(scene: ThumbScene | null): string[] {
  return (scene?.shapes ?? []).filter((shape): shape is ThumbText => shape.type === "text").map((shape) => shape.text);
}

function rects(scene: ThumbScene | null): ThumbRect[] {
  return (scene?.shapes ?? []).filter((shape): shape is ThumbRect => shape.type === "rect");
}

function draw(kind: ThumbKind, id: string, compact = false): ThumbScene {
  const item = CATALOGS.find((catalog) => catalog.kind === kind)!.items.find((entry) => entry.id === id)!;
  const scene = toolThumbnail(kind, item.build(), { compact });
  if (!scene) throw new Error(`No thumbnail for ${id}`);
  return scene;
}

describe("tool template thumbnails", () => {
  it("draws every built-in tool template inside the frame, with theme tones only", () => {
    const tones = new Set<string>(THUMB_TONES);
    for (const { kind, items } of CATALOGS) {
      for (const item of items) {
        for (const compact of [false, true]) {
          const scene = toolThumbnail(kind, item.build(), { compact });
          expect(scene, `${item.id} compact=${compact}`).not.toBeNull();
          expect(scene!.width).toBe(THUMB_WIDTH);
          expect(scene!.height).toBe(THUMB_HEIGHT);
          expect(scene!.shapes.length, item.id).toBeGreaterThan(3);
          for (const shape of scene!.shapes) {
            if (shape.type === "rect") {
              for (const value of [shape.x, shape.y, shape.w, shape.h]) expect(Number.isFinite(value), item.id).toBe(true);
              expect(shape.x, item.id).toBeGreaterThanOrEqual(-0.5);
              expect(shape.y, item.id).toBeGreaterThanOrEqual(-0.5);
              expect(shape.x + shape.w, item.id).toBeLessThanOrEqual(THUMB_WIDTH + 0.5);
              expect(shape.y + shape.h, item.id).toBeLessThanOrEqual(THUMB_HEIGHT + 0.5);
              if (shape.fill) expect(tones.has(shape.fill), `${item.id} ${shape.fill}`).toBe(true);
              if (shape.stroke) expect(tones.has(shape.stroke), `${item.id} ${shape.stroke}`).toBe(true);
            } else if (shape.type === "path") {
              expect(shape.d, item.id).not.toMatch(/NaN|Infinity/);
              expect(tones.has(shape.stroke), item.id).toBe(true);
            } else {
              expect(compact, `${item.id} has text in the compact picture`).toBe(false);
              expect(shape.x, item.id).toBeGreaterThanOrEqual(0);
              expect(shape.x, item.id).toBeLessThanOrEqual(THUMB_WIDTH);
              expect(shape.y, item.id).toBeLessThanOrEqual(THUMB_HEIGHT);
              expect(tones.has(shape.fill), item.id).toBe(true);
            }
          }
        }
      }
    }
  });

  it("draws nothing, without throwing, for empty or malformed documents", () => {
    const bad: unknown[] = [
      null,
      undefined,
      42,
      "text",
      [],
      {},
      { racks: "R1", circuits: 5, runs: {}, steps: null, subnets: "10.0.0.0/8" },
      { racks: [null, 3, "x"], devices: [null], circuits: [null, 7, []], runs: [null, { source: 3 }], steps: [null], subnets: [{ prefix: "not a prefix" }, null] },
    ];
    for (const kind of ["cable", "circuit", "runbook", "racks", "ipplan"] as const) {
      for (const doc of bad) {
        expect(() => toolThumbnail(kind, doc), `${kind} ${JSON.stringify(doc)}`).not.toThrow();
      }
      expect(toolThumbnail(kind, {})).toBeNull();
    }
    // A run with ends that name nothing has nothing to join.
    expect(toolThumbnail("cable", { runs: [{ source: {}, destination: {} }] })).toBeNull();
  });

  it("draws racks to scale with each device on its units, front face only", () => {
    const doc = {
      racks: [
        { name: "R1", heightU: "10", numbering: "Bottom to top" },
        { name: "R2", heightU: "10", numbering: "Top to bottom" },
        { name: "R3", heightU: "5", numbering: "Bottom to top" },
      ],
      devices: [
        { rack: "R1", position: "1", heightU: "2", face: "Front", role: "Server" },
        { rack: "R2", position: "1", heightU: "2", face: "Front", role: "Server" },
        { rack: "R1", position: "5", heightU: "1", face: "Rear", role: "Switch" },
        { rack: "R1", position: "11", heightU: "1", face: "Front", role: "Switch" },
      ],
    };
    const scene = toolThumbnail("racks", doc)!;
    const servers = rects(scene).filter((shape) => shape.fill === "t7");
    expect(servers).toHaveLength(2);
    const [bottomUp, topDown] = servers;
    // U1 of a bottom-to-top rack is at the bottom; of a top-to-bottom rack, at the top.
    expect(bottomUp!.y).toBeGreaterThan(topDown!.y);
    expect(bottomUp!.h).toBeCloseTo(topDown!.h, 5);
    // The rear switch and the switch past the top of the rack are not drawn.
    expect(rects(scene).filter((shape) => shape.fill === "t1")).toHaveLength(0);
    // The 5U rack is half as tall as the 10U racks.
    const frames = rects(scene).filter((shape) => shape.fill === "muted");
    expect(frames).toHaveLength(3);
    expect(frames[2]!.h - 6).toBeCloseTo((frames[0]!.h - 6) / 2, 1);
    expect(texts(scene)).toEqual(["R1", "R2", "R3"]);
    expect(rackRoleTone("Firewall")).toBe("t4");
    expect(rackRoleTone("patch PANEL")).toBe("soft");
    expect(rackRoleTone("Something new")).toBe("other");
  });

  it("draws at most six racks", () => {
    const racks = Array.from({ length: 9 }, (_, index) => ({ name: `R${index + 1}`, heightU: "42" }));
    expect(texts(toolThumbnail("racks", { racks, devices: [] }))).toEqual(["R1", "R2", "R3", "R4", "R5", "R6"]);
  });

  it("draws circuits from sites to carriers, thicker for more bandwidth and dashed for wireless or leaving", () => {
    expect(bandwidthMbps("10 Gbps")).toBe(10_000);
    expect(bandwidthMbps("500/30 Mbps")).toBe(500);
    expect(bandwidthMbps("100 Mb/s")).toBe(100);
    expect(bandwidthMbps("1.5 Mbit")).toBe(1.5);
    expect(bandwidthMbps("Best effort")).toBeNull();
    expect(bandwidthMbps("46 sessions")).toBeNull();

    const scene = toolThumbnail("circuit", {
      circuits: [
        { aSite: "Branch", zSite: "", carrier: "Fiber Co", serviceType: "DIA", bandwidth: "10 Gbps", status: "Active" },
        { aSite: "Branch", zSite: "", carrier: "Cable Co", serviceType: "Broadband", bandwidth: "100 Mbps", status: "Active" },
        { aSite: "Branch", zSite: "", carrier: "Wireless Co", serviceType: "LTE/5G", bandwidth: "Best effort", status: "Active" },
        { aSite: "Branch", zSite: "", carrier: "Telco", serviceType: "PRI", bandwidth: "", status: "Pending disconnect" },
      ],
    })!;
    const lines = scene.shapes.filter((shape) => shape.type === "path");
    expect(lines).toHaveLength(4);
    const [fiber, cable, lte, pri] = lines as Extract<(typeof lines)[number], { type: "path" }>[];
    expect(fiber!.width).toBeGreaterThan(cable!.width);
    expect(fiber!.dashed).toBe(false);
    expect(lte!.dashed).toBe(true);
    expect(lte!.stroke).toBe("t6");
    expect(pri!.dashed).toBe(true);
    expect(pri!.stroke).toBe("danger");
    expect(texts(scene)).toEqual(["Branch", "Fiber Co", "Cable Co", "Wireless Co", "Telco"]);
    // Carriers are pills on the right; the site is a box on the left.
    const site = rects(scene).find((shape) => shape.fill === "elevated")!;
    const carriers = rects(scene).filter((shape) => shape.fill === "accentSoft");
    expect(carriers).toHaveLength(4);
    for (const carrier of carriers) expect(carrier.x).toBeGreaterThan(site.x + site.w);
  });

  it("draws an MPLS template as a star and keeps a far site with its own circuits on the left", () => {
    expect(texts(draw("circuit", "circuit-mpls-hub-spoke"))).toEqual(["Headquarters", "Branch 01", "Branch 02", "Branch 03", "Branch 04", "Carrier VPN"]);
    const loop = toolThumbnail("circuit", {
      circuits: [
        { aSite: "DC East", zSite: "DC West", bandwidth: "100 Gbps" },
        { aSite: "DC West", zSite: "POP", bandwidth: "10 Gbps" },
      ],
    })!;
    expect(texts(loop)).toEqual(["DC East", "DC West", "POP"]);
    expect(rects(loop).filter((shape) => shape.fill === "accentSoft")).toHaveLength(1);
  });

  it("draws cable runs between rooms, stacking floors and joining runs with a count", () => {
    const scene = draw("cable", "cable-multi-floor");
    const labels = texts(scene);
    expect(labels).toContain("Tower");
    expect(labels.filter((label) => label === "Office")).toHaveLength(2);
    expect(labels).toEqual(expect.arrayContaining(["MDF", "IDF2", "IDF3", "×6"]));
    // The top floor is drawn above the ground floor.
    const box = (label: string) => {
      const text = scene.shapes.find((shape): shape is ThumbText => shape.type === "text" && shape.text === label)!;
      return text.y;
    };
    expect(box("IDF3")).toBeLessThan(box("IDF2"));
    expect(box("IDF2")).toBeLessThan(box("MDF"));
    const paths = scene.shapes.filter((shape) => shape.type === "path" && !shape.dashed);
    expect(paths.some((shape) => shape.type === "path" && shape.stroke === "accent")).toBe(true);
    expect(paths.some((shape) => shape.type === "path" && shape.stroke === "t6")).toBe(true);
  });

  it("falls back to racks when every run stays in one room, and arcs past a building in between", () => {
    expect(texts(draw("cable", "cable-data-center-row"))).toEqual(expect.arrayContaining(["DC1", "R12", "R13", "×4"]));
    const campus = draw("cable", "cable-campus");
    expect(texts(campus)).toEqual(expect.arrayContaining(["North", "South", "West", "MDF", "Office"]));
    // North holds two rooms, so its column is wider than South's.
    const columns = rects(campus).filter((shape) => shape.fill === "muted");
    expect(columns).toHaveLength(3);
    expect(columns[0]!.w).toBeGreaterThan(columns[1]!.w);
    // MDF links east, so it sits right of the office on its floor.
    const x = (label: string) => campus.shapes.find((shape): shape is ThumbText => shape.type === "text" && shape.text === label)!.x;
    expect(x("MDF")).toBeGreaterThan(x("Office"));
    // The North to West trunk rises above the rooms instead of running through South.
    const arcs = campus.shapes.filter((shape) => shape.type === "path" && /C[\d.]+ [\d.]+ [\d.]+ [\d.]+/.test(shape.d));
    const tops = arcs.map((shape) => (shape.type === "path" ? Math.min(...shape.d.split(/[ MC]/).filter(Boolean).map(Number).filter((_, index) => index % 2 === 1)) : 0));
    const roomTop = Math.min(...rects(campus).filter((shape) => shape.fill === "elevated" && shape.stroke === "soft").map((shape) => shape.y));
    expect(Math.min(...tops)).toBeLessThan(roomTop);
  });

  it("draws a runbook's phases sized by duration, then its first steps", () => {
    expect(durationMinutes("15")).toBe(15);
    expect(durationMinutes("15 min")).toBe(15);
    expect(durationMinutes("1 h")).toBe(60);
    expect(durationMinutes("1h 30m")).toBe(90);
    expect(durationMinutes("")).toBe(0);
    expect(durationMinutes("soon")).toBe(0);
    expect(phaseTone("Rollback")).toBe("danger");
    expect(phaseTone("Validation")).toBe("t5");
    expect(phaseTone("Custom")).toBe("t3");

    const scene = toolThumbnail("runbook", {
      steps: [
        { phase: "Pre-check", task: "Back up", duration: "10", status: "Done" },
        { phase: "Implementation", task: "Change", duration: "30", status: "" },
        { phase: "Rollback", task: "Undo", duration: "", status: "" },
      ],
    })!;
    const labels = texts(scene);
    expect(labels[0]).toBe("3 steps · 40 min · 3 phases");
    expect(labels).toEqual(expect.arrayContaining(["Back up", "Change", "Undo", "10 min", "30 min"]));
    const segments = rects(scene).filter((shape) => shape.y === 10);
    expect(segments.map((shape) => shape.fill)).toEqual(["t0", "t1", "danger"]);
    expect(segments[1]!.w).toBeGreaterThan(segments[0]!.w * 2);
    // A done step has a filled box.
    expect(rects(scene).filter((shape) => shape.fill === "ok")).toHaveLength(1);

    const long = draw("runbook", "runbook-router-upgrade");
    expect(texts(long).some((label) => /^\+ \d+ more steps$/.test(label))).toBe(true);
  });

  it("draws an IP plan's address blocks by family and its first subnets with VLAN chips", () => {
    const datacenter = draw("ipplan", "ipplan-datacenter");
    const labels = texts(datacenter);
    expect(labels).toEqual(expect.arrayContaining(["IPv4", "IPv6", "V1100", "10.60.10.0/24", "2001:db8:60:10::/64"]));
    expect(labels.some((label) => /^\+ \d+ more subnets$/.test(label))).toBe(true);
    const small = draw("ipplan", "ipplan-small-office");
    expect(texts(small)).not.toContain("IPv6");
    expect(texts(small)).toEqual(expect.arrayContaining(["V10", "10.10.0.0/25", "Users"]));
    // A subnet with no VLAN gets a dash, and the same purpose keeps one tone.
    const plan = toolThumbnail("ipplan", {
      subnets: [
        { prefix: "10.0.0.0/24", vlan: "10", purpose: "Users", name: "A" },
        { prefix: "10.0.1.0/24", vlan: "", purpose: "Users", name: "B" },
        { prefix: "10.0.2.0/31", vlan: "", purpose: "Point-to-point", name: "C" },
      ],
    })!;
    expect(texts(plan)).toEqual(expect.arrayContaining(["V10", "—"]));
    const chips = rects(plan).filter((shape) => shape.h === 12 && shape.x === 10);
    expect(chips.map((shape) => shape.fill)).toEqual(["t0", "t0", "t1"]);
  });

  it("cuts long text to fit", () => {
    expect(fitText("Short", 100, 10)).toBe("Short");
    expect(fitText("A very long carrier name indeed", 60, 10)).toMatch(/…$/);
    expect(fitText("A very long carrier name indeed", 60, 10).length).toBeLessThanOrEqual(Math.floor(60 / 5.6));
    expect(fitText("Anything", 1, 10)).toBe("…");
  });

  it("builds a built-in template's document once, and uses a user template's saved document", () => {
    const card = cableGalleryCards()[0]!;
    const first = builtinToolDocument(card);
    expect(first).toBeTruthy();
    expect(builtinToolDocument(card)).toBe(first);
    expect(toolTemplateDocument(card)).toBe(first);
    const saved = { racks: [{ name: "Mine", heightU: "12" }], devices: [] };
    const [user] = userRacksGalleryCards([
      { id: "user-racks-1", title: "Mine", description: "", tags: [], category: "User created", summary: ["1 rack"], document: saved } as never,
    ]);
    expect(user!.origin).toBe("user");
    expect(toolTemplateDocument(user!)).toBe(saved);
    expect(builtinToolDocument(user!)).toBeUndefined();
    expect(texts(toolThumbnail("racks", toolTemplateDocument(user!)))).toEqual(["Mine"]);
  });
});
