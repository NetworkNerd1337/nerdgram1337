import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap, normalizeDocument } from "../src/cableMap/model.js";
import { compareNeighbors, MAX_NEIGHBOR_FINDINGS, neighborSummary } from "../src/cableMap/neighborCheck.js";
import { NEIGHBOR_CHECK_MAX_BYTES } from "../src/cableMap/neighborCheckStore.js";
import { main } from "../src/cli.js";
import { detectNeighborKind, parseNeighborSource, type NeighborKind } from "../src/neighbors/index.js";
import { blankRow, emptyRackElevation, normalizeRackElevation } from "../src/racks/model.js";
import type { FindSource } from "../src/valueFind.js";
import { makeTempDataDir } from "./helpers.js";

const MAP = "Campus.cablemap.json";
type End = [panel: string, port: string, side?: string];
const end = ([panel, port, side = ""]: End) => ({ rack: "R1", panel, port, side });
const run = (label: string, a: End, z: End, extra: Record<string, unknown> = {}) => ({ id: label.toLowerCase(), label, source: end(a), destination: end(z), status: "installed", ...extra });
const mapDoc = (runs: unknown[], extra: Record<string, unknown> = {}) => normalizeDocument({ ...emptyCableMap("Campus"), runs, ...extra })!;
const mapSource = (runs: unknown[], file = MAP, extra: Record<string, unknown> = {}): FindSource => ({ kind: "cablemap", path: file, name: file, document: mapDoc(runs, extra) });

type Neighbor = [device: string, local: string, remote: string];
const cdp = (host: string, neighbors: Neighbor[]) =>
  [`${host}#show cdp neighbors detail`, ...neighbors.flatMap(([device, local, remote]) => ["-------------------------", `Device ID: ${device}`, `Interface: ${local},  Port ID (outgoing port): ${remote}`])].join("\n") + "\n";
const lldp = (host: string, neighbors: [...Neighbor, chassis?: string][]) =>
  [`${host}#show lldp neighbors detail`, ...neighbors.flatMap(([device, local, remote, chassis = "0011.2233.4455"]) => ["------------------------------------------------", `Local Intf: ${local}`, `Chassis id: ${chassis}`, `Port id: ${remote}`, ...(device ? [`System Name: ${device}`] : [])])].join("\n") + "\n";

function check(text: string, runs: unknown[] | FindSource[], kind: NeighborKind = "cdp") {
  const parsed = parseNeighborSource(kind, text);
  const sources = (runs as { kind?: string }[]).some((item) => item.kind) ? (runs as FindSource[]) : [mapSource(runs)];
  return compareNeighbors(MAP, parsed.links, parsed.reporters!, sources);
}
const kinds = (result: { findings: { kind: string }[] }) => result.findings.map((item) => item.kind);

describe("compareNeighbors", () => {
  it("matches, and names a different device, a different port, a missing link, and a cable that is not seen", () => {
    const result = check(
      cdp("core-sw1", [
        ["access-sw1.example.com", "GigabitEthernet1/0/1", "GigabitEthernet1/0/48"],
        ["access-sw3", "Gi1/0/2", "Gi1/0/48"],
        ["access-sw4", "Gi1/0/3", "Gi1/0/48"],
        ["access-sw9", "Gi1/0/5", "Gi1/0/48"],
      ]),
      [
        run("C-1", ["access-sw1", "Gi1/0/48"], ["CORE-SW1", "Gi1/0/1"]),
        run("C-2", ["core-sw1", "Gi1/0/2"], ["access-sw2", "Gi1/0/48"]),
        run("C-3", ["core-sw1", "Gi1/0/3"], ["access-sw4", "Gi1/0/47"]),
        run("C-7", ["core-sw1", "Gi1/0/7"], ["access-sw7", "Gi1/0/48"]),
        run("C-8", ["core-sw1", "Gi1/0/8"], ["access-sw8", "Gi1/0/48"], { status: "planned" }),
        run("C-9", ["core-sw1", "Gi1/0/9"], ["access-sw8", "Gi1/0/48"], { status: "abandoned" }),
        run("C-10", ["dist-1", "Gi1/0/1"], ["dist-2", "Gi1/0/1"]),
      ],
    );
    expect(result).toMatchObject({ devices: ["core-sw1"], neighbors: 4, matched: 1, differences: 3, unseen: 1, more: 0, notes: [] });
    expect(result.findings.map((item) => [item.kind, item.cable, item.message])).toEqual([
      ["different", "C-2", "core-sw1 Gi1/0/2 sees access-sw3 Gi1/0/48. C-2 records core-sw1 Gi1/0/2 to access-sw2 Gi1/0/48."],
      ["port", "C-3", "core-sw1 Gi1/0/3 sees access-sw4 Gi1/0/48. C-3 records core-sw1 Gi1/0/3 to access-sw4 Gi1/0/47."],
      ["missing", "", "core-sw1 Gi1/0/5 sees access-sw9 Gi1/0/48. No cable in use is recorded on either port."],
      ["unseen", "C-7", "C-7 records core-sw1 Gi1/0/7 to access-sw7 Gi1/0/48. core-sw1 reports no neighbor on that port."],
    ]);
    expect(neighborSummary(result)).toBe("Read 4 neighbors. 1 matches the map. 3 differences. 1 recorded cable was not seen.");
  });

  it("finds a cable recorded on another local port from the neighbor's end, and does not list it twice", () => {
    const result = check(cdp("sw1", [["sw2", "Gi1/0/2", "Gi1/0/48"]]), [run("C-1", ["sw1", "Gi1/0/7"], ["sw2", "Gi1/0/48"])]);
    expect(result.findings.map((item) => item.message)).toEqual(["sw1 Gi1/0/2 sees sw2 Gi1/0/48. C-1 records sw2 Gi1/0/48 to sw1 Gi1/0/7."]);
  });

  const PATCHED = [run("C-1", ["sw1", "Gi1/0/1"], ["PP-01", "1"]), run("C-2", ["PP-01", "01"], ["PP-02", "1"]), run("C-3", ["PP-02", "1"], ["sw2", "Gi1/0/48"])];
  it("follows patch panels with no role or face recorded", () => {
    expect(check(cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/48"]]), PATCHED)).toMatchObject({ matched: 1, findings: [] });
    const wrong = check(cdp("sw1", [["sw3", "Gi1/0/1", "Gi1/0/48"]]), PATCHED);
    expect(wrong.findings.map((item) => item.message)).toEqual(["sw1 Gi1/0/1 sees sw3 Gi1/0/48. C-1 records sw1 Gi1/0/1 to sw2 Gi1/0/48."]);
    // Both ends in the output, and neither sees the other: one path, one finding.
    const quiet = check(cdp("sw1", [["x1", "Gi1/0/9", "Gi0/1"]]) + cdp("sw2", [["x2", "Gi1/0/9", "Gi0/1"]]), PATCHED);
    expect(kinds(quiet)).toEqual(["missing", "missing", "unseen"]);
  });

  it("says where a path stops at a panel", () => {
    const racks: FindSource = {
      kind: "racks",
      path: "Hall.racks.json",
      name: "Hall",
      document: normalizeRackElevation({ ...emptyRackElevation("Hall"), racks: [{ id: "k1", name: "R1" }], devices: [{ ...blankRow("devices", "d1"), rack: "R1", name: "PP-02", role: "Patch panel" }] })!,
    };
    const result = check(cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/48"]]), [mapSource(PATCHED.slice(0, 2)), racks]);
    expect(result.findings.map((item) => [item.kind, item.message])).toEqual([["incomplete", "sw1 Gi1/0/1 sees sw2 Gi1/0/48. C-1 leads to PP-02 1, and nothing is recorded past it."]]);
  });

  it("never treats a device in the output as a panel, even with a port used twice", () => {
    const result = check(cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/48"]]), [run("C-1", ["sw1", "Gi1/0/1"], ["sw2", "Gi1/0/48"]), run("C-2", ["sw2", "Gi1/0/48"], ["sw3", "Gi1/0/1"])]);
    expect(result).toMatchObject({ matched: 1, findings: [] });
  });

  it("follows a fiber strand between two panels", () => {
    const trunks = [{ id: "t1", label: "F-1", media: "OS2", connector: "LC", strands: 12, sourcePanel: "FP-1", destinationPanel: "FP-2" }];
    const runs = [
      run("C-1", ["sw1", "Te1/1/1"], ["FP-1", "3", "front"]),
      run("F-1-3", ["FP-1", "3", "rear"], ["FP-2", "3", "rear"], { trunkId: "t1", strand: "3" }),
      run("C-2", ["FP-2", "3", "front"], ["sw2", "Te1/1/1"]),
    ];
    expect(check(cdp("sw1", [["sw2", "Te1/1/1", "Te1/1/1"]]), [mapSource(runs, MAP, { trunks })])).toMatchObject({ matched: 1, findings: [] });
  });

  it("asks for a port the map leaves blank", () => {
    const result = check(cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/48"], ["sw3", "Gi1/0/2", "Gi1/0/48"]]), [run("C-1", ["sw1", ""], ["sw2", "Gi1/0/48"]), run("C-2", ["sw1", "Gi1/0/2"], ["sw3", ""])]);
    expect(result.findings.map((item) => [item.kind, item.message])).toEqual([
      ["no-port", "sw1 Gi1/0/1 sees sw2 Gi1/0/48. C-1 records sw2 Gi1/0/48 to sw1 with no port."],
      ["no-port", "sw1 Gi1/0/2 sees sw3 Gi1/0/48. C-2 records sw1 Gi1/0/2 to sw3 with no port."],
    ]);
  });

  it("does not call a neighbor with no name, a host's MAC port, or an index a difference", () => {
    const runs = [run("C-1", ["sw1", "Gi1/0/1"], ["ap-1", "eth0"]), run("C-2", ["sw1", "Gi1/0/2"], ["srv-1", "eno1"]), run("C-3", ["sw1", "Gi1/0/3"], ["mx1", "ge-0/0/1"])];
    const result = check(lldp("sw1", [["", "Gi1/0/1", "0011.2233.4455"], ["srv-1", "Gi1/0/2", "0011.2233.4466"], ["mx1", "Gi1/0/3", "520"]]), runs, "lldp");
    expect(result).toMatchObject({ matched: 2, differences: 0, unseen: 0 });
    expect(kinds(result)).toEqual(["unnamed"]);
  });

  it("matches a Junos port with and without its unit, and keeps two full names apart", () => {
    const result = check(lldp("mx1", [["mx2", "ge-0/0/1.0", "ge-0/0/2"], ["sw1.b.example", "ge-0/0/3", "Gi1/0/1"]]), [run("C-1", ["mx1", "ge-0/0/1"], ["mx2", "ge-0/0/2.0"]), run("C-2", ["mx1", "ge-0/0/3"], ["sw1.a.example", "Gi1/0/1"])], "lldp");
    expect(result.matched).toBe(1);
    expect(kinds(result)).toEqual(["different"]);
  });

  it("counts a link seen from both ends once, and still checks the second device's other ports", () => {
    const text = cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/1"]]) + cdp("sw2", [["sw1", "Gi1/0/1", "Gi1/0/1"]]);
    const result = check(text, [run("C-1", ["sw1", "Gi1/0/1"], ["sw2", "Gi1/0/1"]), run("C-2", ["sw2", "Gi1/0/2"], ["sw3", "Gi1/0/1"])]);
    expect(result).toMatchObject({ devices: ["sw1", "sw2"], neighbors: 1, matched: 1, unseen: 1 });
  });

  it("does not compare a second neighbor on a port that already matches", () => {
    const result = check(cdp("sw1", [["phone-1", "Gi1/0/1", "Port 1"], ["sw2", "Gi1/0/1", "Gi1/0/1"]]), [run("C-1", ["sw1", "Gi1/0/1"], ["sw2", "Gi1/0/1"])]);
    expect(result).toMatchObject({ matched: 1, findings: [], notes: ["1 neighbor shares a port with one that is recorded, and was not compared."] });
  });

  it("uses another map's cable only when this one has none, and says when a device is not in this map", () => {
    const other = mapSource([run("X-1", ["sw1", "Gi1/0/1"], ["sw2", "Gi1/0/1"]), run("X-2", ["sw1", "Gi1/0/5"], ["sw2", "Gi1/0/5"])], "Other.cablemap.json");
    const result = check(cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/1"]]), [mapSource([run("C-1", ["a", "1"], ["b", "1"])]), other]);
    expect(result).toMatchObject({ matched: 1, unseen: 0, findings: [] });
    expect(result.notes).toEqual(["This map has no cable in use on sw1. Check that the name is spelled the same in the map.", "1 matching link is recorded in another cable map."]);
    const mine = check(cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/1"]]), [mapSource([run("C-1", ["sw1", "Gi1/0/1"], ["sw9", "Gi1/0/1"])]), other]);
    expect(mine.findings.map((item) => [item.kind, item.path])).toEqual([["different", MAP]]);
  });

  it("limits a long list and stays quick on a large one", () => {
    const many = Array.from({ length: 4_000 }, (_, index): Neighbor => [`acc-${index}`, `Gi${index}/0/1`, "Gi1/0/48"]);
    const started = Date.now();
    const result = check(cdp("core", many), many.slice(0, 2_000).map(([device, port], index) => run(`C-${index}`, ["core", port], [device, "Gi1/0/48"])));
    expect(result).toMatchObject({ matched: 2_000, differences: 2_000, more: 2_000 - MAX_NEIGHBOR_FINDINGS });
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

describe("hostile neighbor text", () => {
  const SIZE = NEIGHBOR_CHECK_MAX_BYTES - 100;
  // One long line, and as many lines as fit at the length that is still read.
  for (const [name, pad] of [["interface=", "interface="], ["a long word", "a"], ["spaces", " "], ["commas", ", "]] as const) {
    it(`reads 5 MB of ${name} quickly`, () => {
      const long = `sw1#show lldp neighbors detail\n${pad.repeat(SIZE / pad.length)}`;
      const lines = `sw1#show lldp neighbors detail\n${`${pad.repeat(1_999 / pad.length)}\n`.repeat(SIZE / 2_000)}`;
      const started = Date.now();
      for (const text of [long, lines]) {
        detectNeighborKind(text);
        for (const kind of ["cdp", "lldp"] as const) parseNeighborSource(kind, text);
      }
      expect(Date.now() - started).toBeLessThan(5_000);
    });
  }

  it("still reads LLDP JSON on one long line, and a MikroTik row", () => {
    const item = (index: number) => ({ [`eth${index}`]: { chassis: { [`sw${index}`]: { id: { type: "mac", value: "00:11:22:33:44:55" } } }, port: { id: { type: "ifname", value: "Gi1/0/1" } } } });
    const text = JSON.stringify({ interface: Array.from({ length: 100 }, (_, index) => item(index)).reduce((all, one) => ({ ...all, ...one }), {}) });
    const json = `{"lldp":${text}}`;
    expect(json.length).toBeGreaterThan(4_000);
    expect(detectNeighborKind(json)).toBe("lldp");
    expect(parseNeighborSource("lldp", json, { localDevice: "srv" }).links).toHaveLength(100);
    expect(detectNeighborKind('0 interface=ether1 address=192.0.2.1 identity="core"')).toBe("lldp");
    expect(detectNeighborKind("identity=core interface=ether1")).toBeNull();
  });
});

describe("checking a cable map over the API and CLI", () => {
  const json = { "Content-Type": "application/json", Origin: "http://localhost:8787", Host: "localhost:8787" };
  let dir = "";
  let cleanup = async () => {};
  let app: ReturnType<typeof createApp>;
  let token = "";
  const DOC = JSON.stringify(mapDoc([run("C-1", ["sw1", "Gi1/0/1"], ["sw2", "Gi1/0/1"]), run("C-2", ["sw1", "Gi1/0/2"], ["sw3", "Gi1/0/1"])]));
  const GOOD = cdp("sw1", [["sw2", "Gi1/0/1", "Gi1/0/1"]]);
  const BAD = cdp("sw1", [["private-sw9", "Gi1/0/1", "Gi1/0/1"]]);

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    app = createApp();
    token = (await request(app).post("/api/tokens").set(json).send({ name: "read", scope: "read" })).body.token as string;
    await fs.writeFile(path.join(dir, MAP), DOC);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanup();
  });
  const post = (body: unknown, route = "/api/v1/cablemaps/check-neighbors") =>
    request(app).post(route).set({ ...json, Authorization: `Bearer ${token}` }).send(body as object);

  it("gives the browser and a read token the same result, and saves and logs nothing", async () => {
    const before = (await fs.readdir(dir, { recursive: true })).sort();
    const logged: string[] = [];
    for (const name of ["log", "info", "warn", "error"] as const) vi.spyOn(console, name).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")));
    const api = await post({ path: MAP, output: BAD });
    expect(api.status, api.text).toBe(200);
    expect(api.body).toMatchObject({ path: MAP, protocol: "cdp", devices: ["sw1"], neighbors: 1, matched: 0, differences: 1, unseen: 1 });
    expect((await post({ path: MAP, output: BAD }, "/api/cablemaps/check-neighbors")).body).toEqual(api.body);

    const refused = await Promise.all([
      post({ path: MAP }),
      post({ path: MAP, output: "private-sw9 is not neighbor output" }),
      post({ path: "Gone.cablemap.json", output: BAD }),
      post({ path: "Lab.mmd", output: BAD }),
      post({ path: MAP, output: BAD.split("\n").slice(1).join("\n") }),
      post({ path: MAP, output: "private-sw9".padEnd(NEIGHBOR_CHECK_MAX_BYTES + 1, "x") }),
    ]);
    expect(refused.map((res) => res.status)).toEqual([400, 400, 404, 400, 400, 413]);
    expect(refused[4]!.body.code).toBe("local_device");
    expect(refused.map((res) => res.text).join("\n")).not.toContain("private-sw9");
    expect(logged.join("\n")).not.toContain("private-sw9");
    expect((await fs.readdir(dir, { recursive: true })).sort()).toEqual(before);
    expect(await fs.readFile(path.join(dir, MAP), "utf8")).toBe(DOC);
    expect((await request(app).post("/api/v1/cablemaps/check-neighbors").set(json).send({ path: MAP, output: BAD })).status).toBe(401);
  });

  it("reads a 4 MB file with more neighbors than a diagram allows", async () => {
    const block = (index: number) => `-------------------------\r\nDevice ID: acc-${index}.example.com\r\nEntry address(es): \r\n  IP address: 192.0.2.1\r\nPlatform: cisco WS-C2960X,  Capabilities: Switch IGMP \r\nInterface: GigabitEthernet${index}/0/1,  Port ID (outgoing port): GigabitEthernet1/0/48\r\nHoldtime : 150 sec\r\n\r\nVersion :\r\n${"Cisco IOS Software, Version 15.2(7)E, RELEASE SOFTWARE ".repeat(5)}\r\n\r\n`;
    let output = "sw1#show cdp neighbors detail\r\n";
    let count = 0;
    while (output.length < 4.4 * 1024 * 1024) output += block((count += 1));
    expect(count).toBeGreaterThan(5_000);
    const started = Date.now();
    const res = await post({ path: MAP, output });
    expect(res.status, res.text.slice(0, 200)).toBe(200);
    expect(res.body).toMatchObject({ neighbors: count, differences: count });
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("reads output with no prompt when the device is named, and notes a neighbor it cannot read", async () => {
    const output = `${GOOD.split("\n").slice(1).join("\n")}-------------------------\nDevice ID: sw7\nInterface: Gi1/0/7\n`;
    const res = await post({ path: MAP, output, localDevice: "sw1" });
    expect(res.body).toMatchObject({ matched: 1, notes: [expect.stringContaining("is missing remote port")] });
  });

  it("check-neighbors exits 1 on a difference, 0 when a cable is only not seen, and 2 on bad usage", async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const flags = ["--url", `http://127.0.0.1:${(server.address() as AddressInfo).port}`, "--token", token];
    const cli = async (args: string[], stdin?: string) => {
      let stdout = "";
      const code = await main(["check-neighbors", ...args, ...flags], { stdout: (chunk) => (stdout += chunk), stderr: () => undefined, env: {}, stdin });
      return { code, stdout };
    };
    try {
      const file = path.join(dir, "sw1.txt");
      await fs.writeFile(file, BAD);
      const bad = await cli([MAP, file]);
      expect(bad.code).toBe(1);
      expect(bad.stdout).toBe(
        `${file}:3: sw1 Gi1/0/1 sees private-sw9 Gi1/0/1. C-1 records sw1 Gi1/0/1 to sw2 Gi1/0/1.\nnot seen: C-2 records sw1 Gi1/0/2 to sw3 Gi1/0/1. sw1 reports no neighbor on that port.\nRead 1 neighbor. 0 match the map. 1 difference. 1 recorded cable was not seen.\n`,
      );
      expect((await cli([MAP], GOOD)).code).toBe(0);
      const named = await cli([MAP, "-", "--local-device", "sw1", "--json"], GOOD.split("\n").slice(1).join("\n"));
      expect(named.code).toBe(0);
      expect(JSON.parse(named.stdout)).toMatchObject({ ok: true, matched: 1, unseen: 1 });
      expect((await cli([])).code).toBe(2);
      expect((await cli([file, MAP])).code).toBe(2);
      expect((await cli(["Gone.cablemap.json", file])).code).toBe(1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
