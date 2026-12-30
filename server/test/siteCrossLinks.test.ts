import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { SiteCrossLink, SiteLinkResult } from "../src/sites/crossLinks.js";
import { readSiteOverview } from "../src/sites/overview.js";
import { linkSiteDocuments } from "../src/sites/crossLinksStore.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

describe("links between a site package's documents", () => {
  let data: { dir: string; cleanup: () => Promise<void> };
  let api: ReturnType<typeof createApp>;

  const put = async (tool: string, file: string, document: Record<string, unknown>) => {
    const response = await request(api).put(`/api/${tool}/file`).set(json).send({ path: file, document: { version: 1, ...document } });
    expect(response.status, response.text).toBe(200);
  };
  const run = (id: string, rack: string) => ({ id, label: id, source: { rack, ru: "10" }, destination: {} });
  const racks = (name: string, rack: string) => ({
    kind: "nerdgram.racks",
    name,
    racks: [{ id: "r1", name: rack }],
    devices: [{ id: "d1", name: `sw-${rack}`, rack, position: "10", mgmtAddress: "192.0.2.10" }],
    ports: [{ id: "p1", rack, device: `sw-${rack}`, name: "Gi1", vlan: "20" }],
  });
  const plan = (name: string, prefix: string, ids: string[]) => ({
    kind: "nerdgram.ipplan",
    name,
    subnets: [{ id: "s1", prefix }],
    vlans: ids.map((vlanId, index) => ({ id: `v${index}`, vlanId })),
  });
  const site = (links: unknown[]) => ({ kind: "nerdgram.site", version: 1, name: "Lab", links });
  const unlinked = async (links: unknown[]): Promise<SiteCrossLink[]> =>
    (await request(api).post("/api/sites/overview").set(json).send({ path: "", document: site(links) })).body.unlinked;
  const link = async (links: unknown[], pairs: { from: string; to: string }[]) =>
    request(api).post("/api/sites/link").set(json).send({ document: site(links), links: pairs });
  const warnings = async (tool: string, file: string) => {
    const { checkToolDocument } = await import("../src/toolDocuments.js");
    return (await checkToolDocument(file, tool as "racks")).warnings.map((item) => (item as { message: string }).message).join("\n");
  };

  const PLAN = "Lab.ipplan.json";
  const MAP = "Lab.cablemap.json";
  const RACKS = "Hall.racks.json";
  const ALL = [{ path: PLAN }, { path: MAP }, { path: RACKS }];

  beforeEach(async () => {
    data = await makeTempDataDir();
    api = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
    await put("racks", RACKS, racks("Hall", "R1"));
    await put("ipplans", PLAN, plan("Lab", "198.51.100.0/24", ["30"]));
    await put("cablemaps", MAP, { kind: "nerdgram.cablemap", name: "Lab", runs: [run("C1", "R9")] });
  });
  afterEach(() => data.cleanup());

  it("lists missing links with what they check and what matches", async () => {
    expect(await unlinked(ALL)).toEqual([
      expect.objectContaining({ from: PLAN, to: RACKS, match: "Nothing matches", suggested: true }),
      expect.objectContaining({ from: MAP, to: RACKS, match: "Nothing matches", suggested: true }),
    ]);
    await put("ipplans", "Match.ipplan.json", plan("Match", "192.0.2.0/24", ["20"]));
    const [match] = await unlinked([{ path: "Match.ipplan.json" }, { path: RACKS }]);
    expect(match?.match).toBe("1 of 1 management address, 1 of 1 port VLAN in the plan");
  });

  it("makes the existing checks run on each document, and nothing before", async () => {
    expect(await warnings("racks", RACKS)).toBe("");
    const before = await fs.readFile(path.join(data.dir, PLAN), "utf8");
    await unlinked(ALL);
    expect(await fs.readFile(path.join(data.dir, PLAN), "utf8")).toBe(before);

    const response = await link(ALL, [{ from: PLAN, to: RACKS }, { from: MAP, to: RACKS }]);
    expect(response.status).toBe(200);
    const result = response.body as SiteLinkResult;
    expect(result.linked).toEqual([{ from: PLAN, to: RACKS }, { from: MAP, to: RACKS }]);
    expect(result.skipped).toEqual([]);
    expect(result.problems.map((item) => item.path).sort()).toEqual([RACKS, MAP]);
    expect(await warnings("racks", RACKS)).toContain("is in no subnet of IP plan Lab");
    expect(await warnings("racks", RACKS)).toContain("VLAN 20 is not in IP plan Lab");
    expect(await warnings("cablemaps", MAP)).toContain("rack R9");
    expect(await unlinked(ALL)).toEqual([]);
  });

  it("does not suggest a shared plan, a cable map with racks elsewhere, or a diagram", async () => {
    const map = path.join(data.dir, MAP);
    const cables = JSON.parse(await fs.readFile(map, "utf8")) as { runs: unknown[] };
    cables.runs = [run("C1", "R1"), run("C2", "R9")];
    await fs.writeFile(map, JSON.stringify(cables));
    await fs.writeFile(path.join(data.dir, "Net.mmd"), "flowchart LR\n  a[sw-R1] --> b[Other]\n");
    await fs.writeFile(path.join(data.dir, "Plain.mmd"), "flowchart LR\n  a --> b\n");
    const links = [{ path: PLAN, rows: { match: ["Lab"], add: [], omit: [], vlans: [] } }, { path: MAP }, { path: RACKS }, { path: "Net.mmd" }, { path: "Plain.mmd" }];
    const found = await unlinked(links);
    expect(found.map((item) => [item.from, item.to, item.suggested])).toEqual([
      [PLAN, RACKS, false],
      [MAP, RACKS, false],
      ["Net.mmd", RACKS, false],
    ]);
    expect(found[0]?.reason).toContain("shared");
    expect(found[1]).toMatchObject({ match: "1 of 2 racks match", reason: expect.stringContaining("R9") });
    expect(found[2]?.match).toBe("1 device name matches");

    const { body } = await link(links, [{ from: "Net.mmd", to: RACKS }]);
    expect(body.linked).toEqual([{ from: "Net.mmd", to: RACKS }]);
    const source = await fs.readFile(path.join(data.dir, "Net.mmd"), "utf8");
    expect(source).toContain(RACKS);
    expect(source).toContain("layers: true");
  });

  it("skips and names a locked, missing, or unsavable document", async () => {
    await put("ipplans", "Bad.ipplan.json", plan("Bad", "203.0.113.0/24", []));
    // An overlap nobody approved, as an older release or another program could leave it.
    const file = path.join(data.dir, "Bad.ipplan.json");
    const bad = JSON.parse(await fs.readFile(file, "utf8")) as { subnets: Record<string, string>[] };
    bad.subnets.push({ ...bad.subnets[0]!, id: "s2", prefix: "203.0.113.128/25" });
    await fs.writeFile(file, JSON.stringify(bad));
    expect((await request(api).post("/api/lock").set(json).send({ path: MAP, sessionId: "tab-other" })).status).toBe(200);
    const links = [...ALL, { path: "Bad.ipplan.json" }, { path: "Gone.ipplan.json" }];
    const { body } = await link(links, [MAP, "Bad.ipplan.json", "Gone.ipplan.json"].map((from) => ({ from, to: RACKS })));
    expect(body.linked).toEqual([]);
    const reasons = Object.fromEntries((body as SiteLinkResult).skipped.map((item) => [item.path, item.reason]));
    expect(reasons[MAP]).toBe("Someone is editing it.");
    expect(reasons["Bad.ipplan.json"]).toMatch(/could not be saved.*overlap/i);
    expect(reasons["Gone.ipplan.json"]).toBe("This document is not in the library.");
  });

  it("refuses a document outside the package and a pair that holds no link", async () => {
    expect((await link([{ path: PLAN }], [{ from: PLAN, to: RACKS }])).status).toBe(400);
    expect((await link(ALL, [{ from: RACKS, to: PLAN }])).status).toBe(400);
    expect((await link(ALL, [])).status).toBe(400);
  });

  it("links a saved package's suggested documents, and leaves the package file alone", async () => {
    await put("sites", "Lab.site.json", site(ALL));
    const before = await fs.readFile(path.join(data.dir, "Lab.site.json"), "utf8");
    expect((await readSiteOverview("Lab.site.json")).unlinked).toHaveLength(2);
    expect((await linkSiteDocuments({ path: "Lab.site.json", suggested: true })).linked).toHaveLength(2);
    expect((await readSiteOverview("Lab.site.json")).unlinked).toEqual([]);
    expect(await linkSiteDocuments({ path: "Lab.site.json", suggested: true })).toEqual({ linked: [], skipped: [], problems: [] });
    expect(await fs.readFile(path.join(data.dir, "Lab.site.json"), "utf8")).toBe(before);
    await expect(linkSiteDocuments({ path: PLAN, suggested: true })).rejects.toMatchObject({ status: 400 });
  });
});
