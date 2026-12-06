import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { bundledManifest, bundledOui, countsOf, loadOuiRows, lookupOui, MISSING_OUI_SNAPSHOT, ouiStatus, parseOuiCsv, readSnapshotRows, snapshotStatus, syncOui } from "../src/oui.js";
import { modelFromMacTable } from "../src/macTopology.js";

const fixture = parseOuiCsv(fs.readFileSync(path.resolve("test/fixtures/oui-sample.csv"), "utf8"));

describe("OUI lookup", () => {
  const rows = bundledOui();

  it("resolves known assignments from the bundled snapshot with no network", () => {
    expect(lookupOui("08:00:27:00:00:01", rows).vendor).toBe("PCS Systemtechnik GmbH");
    expect(lookupOui("F4:4E:05:00:00:01", rows).vendor).toMatch(/Cisco Systems/);
    expect(lookupOui("00:1A:A0:00:00:01", rows).vendor).toBe("Dell Inc.");
    expect(lookupOui("EA:27:01:00:00:01", rows).vendor).toBe("ACCE Technology Corp.");
    expect(rows.some((row) => row.org.startsWith("Example "))).toBe(false);
  });

  it("prefers a real MA-M or MA-S assignment over the shorter MA-L prefix", () => {
    expect(lookupOui("C8:5C:E2:F0:00:01", rows).vendor).toBe("IEEE Registration Authority");
    expect(lookupOui("C8:5C:E2:70:00:01", rows).vendor).toBe("SYNERGY SYSTEMS AND SOLUTIONS");
    expect(lookupOui("8C:1F:64:0F:60:01", rows).vendor).toBe("IEEE Registration Authority");
    expect(lookupOui("8C:1F:64:AF:A0:01", rows).vendor).toBe("DATA ELECTRONIC DEVICES, INC");
  });

  it("records the snapshot date and one count per registry", () => {
    const manifest = bundledManifest();
    expect(manifest.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(manifest.counts).toEqual(countsOf(rows));
    expect(manifest.counts["MA-L"]).toBeGreaterThan(1000);
    expect(manifest.counts["MA-M"]).toBeGreaterThan(100);
    expect(manifest.counts["MA-S"]).toBeGreaterThan(100);
    expect(manifest.counts.CID).toBeGreaterThan(10);
    expect(ouiStatus().source).toBe("snapshot");
  });

  it("labels private, virtual, multicast, broadcast, and unknown MACs", () => {
    expect(lookupOui("02:11:22:33:44:55", rows)).toMatchObject({ vendor: "Private/random", kind: "private" });
    expect(lookupOui("00:50:56:aa:bb:cc", rows)).toMatchObject({ vendor: "VMware", kind: "virtual", hint: "hypervisor" });
    expect(lookupOui("00:00:0c:07:ac:01", rows)).toMatchObject({ vendor: "HSRP", kind: "virtual" });
    expect(lookupOui("00:00:5e:00:01:01", rows)).toMatchObject({ vendor: "VRRP", kind: "virtual" });
    expect(lookupOui("01:00:5e:00:00:01", rows).kind).toBe("multicast");
    expect(lookupOui("ff:ff:ff:ff:ff:ff", rows).kind).toBe("broadcast");
    expect(lookupOui("00:08:33:00:00:01", rows)).toMatchObject({ vendor: "Unknown vendor", kind: "unknown" });
  });

  it("parses a quoted organization name", () => {
    const parsed = parseOuiCsv('MA-L,005056,"VMware, Inc.","3401 Hillview"\n');
    expect(parsed[0]?.org).toBe("VMware, Inc.");
  });
});

describe("MAC port inventory", () => {
  const text = `access-sw#show mac address-table
10    0011.2200.0001    DYNAMIC     Gi1/0/1
20    0800.2700.0001    DYNAMIC     Gi1/0/2
${Array.from({ length: 8 }, (_, index) => `30    0011.22${String(index).padStart(2, "0")}.0099    DYNAMIC     Gi1/0/24`).join("\n")}
`;

  it("draws the switch, the port, the learned MAC, and one uplink node", () => {
    const model = modelFromMacTable(text, fixture);
    expect(model.kind).toBe("ports");
    expect(model.devices.map((device) => device.name)).toContain("access-sw");
    expect(model.devices.map((device) => device.name)).toContain("Gi1/0/1");
    expect(model.devices.some((device) => device.name.includes("Example Phone Labs"))).toBe(true);
    expect(model.devices.some((device) => device.capability.includes("Guess: phone"))).toBe(true);
    const unknown = model.devices.find((device) => device.name.includes("0800.2700.0001"));
    expect(unknown?.unknown).toBe(true);
    expect(model.devices.filter((device) => device.name === "uplink (8 MACs)")).toHaveLength(1);
    expect(model.devices.some((device) => device.name.includes("0099"))).toBe(false);
  });

  it("still draws the inventory when the bundled snapshot cannot be read", () => {
    const rows = readSnapshotRows(path.join(os.tmpdir(), "nerdgram-missing-oui.txt.gz"));
    expect(rows).toEqual([]);
    const model = modelFromMacTable(text, rows);
    expect(model.kind).toBe("ports");
    expect(model.devices.some((device) => device.name === "access-sw")).toBe(true);
    const leaf = model.devices.find((device) => device.capability.includes("0011.2200.0001"));
    expect(leaf?.platform).toBe("Unknown vendor");
    expect(leaf?.unknown).toBe(true);
    const missing = path.join(os.tmpdir(), "nerdgram-missing-oui");
    fs.mkdirSync(missing, { recursive: true });
    fs.writeFileSync(path.join(missing, "oui.txt.gz"), "not a gzip snapshot");
    const status = snapshotStatus(path.join(missing, "oui.txt.gz"), path.join(missing, "oui-manifest.json"));
    expect(status).toMatchObject({ source: "missing", rows: 0, status: MISSING_OUI_SNAPSHOT });
    expect(status.status).toBe("bundled OUI snapshot missing");
    fs.rmSync(missing, { recursive: true, force: true });
  });
});

describe("syncOui", () => {
  const previous = process.env.NERDGRAM_DATA_DIR;
  let dir = "";

  afterEach(() => {
    if (previous == null) delete process.env.NERDGRAM_DATA_DIR;
    else process.env.NERDGRAM_DATA_DIR = previous;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("writes a local cache from mocked downloads and leaves it in place when a later download fails", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "nerdgram-oui-"));
    process.env.NERDGRAM_DATA_DIR = dir;
    const bodies: Record<string, string> = {
      "https://standards-oui.ieee.org/oui/oui.csv": 'Registry,Assignment,Organization Name,Organization Address\nMA-L,080027,"PCS Systemtechnik GmbH","Lab"\n',
      "https://standards-oui.ieee.org/oui28/mam.csv": "Registry,Assignment,Organization Name,Organization Address\nMA-M,C85CE27,SYNERGY SYSTEMS AND SOLUTIONS,Lab\n",
      "https://standards-oui.ieee.org/oui36/oui36.csv": 'Registry,Assignment,Organization Name,Organization Address\nMA-S,8C1F64AFA,"DATA ELECTRONIC DEVICES, INC",Lab\n',
      "https://standards-oui.ieee.org/cid/cid.csv": "Registry,Assignment,Organization Name,Organization Address\nCID,EA2701,ACCE Technology Corp.,Lab\n",
    };
    const fetchImpl = async (url: string) => new Response(bodies[url] ?? "", { status: bodies[url] ? 200 : 404 });
    const saved = await syncOui(fetchImpl as typeof fetch);
    expect(saved.rows).toBe(4);
    expect(saved.counts).toEqual({ "MA-L": 1, "MA-M": 1, "MA-S": 1, CID: 1 });
    expect(lookupOui("08:00:27:11:22:33", loadOuiRows()).vendor).toBe("PCS Systemtechnik GmbH");
    expect(ouiStatus().source).toBe("cache");
    const failing = async () => new Response("", { status: 503 });
    await expect(syncOui(failing as typeof fetch)).rejects.toThrow(/left unchanged/);
    expect(lookupOui("F4:4E:05:00:00:01", loadOuiRows()).vendor).toBe("Unknown vendor");
    expect(lookupOui("08:00:27:11:22:33", loadOuiRows()).vendor).toBe("PCS Systemtechnik GmbH");
  });
});
