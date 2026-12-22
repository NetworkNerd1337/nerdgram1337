import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { main } from "../src/cli.js";
import { checkConfigAgainstPlan, readConfigFacts } from "../src/ipplans/configCheck.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../src/ipplans/model.js";
import { CONFIG_CHECK_MAX_BYTES } from "../src/ipplans/planTools.js";
import type { ConfigFormat } from "../src/configText.js";
import { makeTempDataDir } from "./helpers.js";

const json = { "Content-Type": "application/json" };
const SECRET = "synthetic-secret-value";

/** One configuration per format, each with a VLAN and an address the plan does not have. */
const CONFIGS: Record<ConfigFormat, string> = {
  ios: `hostname lab-r1\nusername admin secret 0 ${SECRET}\nvlan 30\ninterface GigabitEthernet0/1\n ip address 172.16.0.1 255.255.255.0\n`,
  nxos: `hostname lab-n1\nfeature bgp\nvlan 30\ninterface Ethernet1/1\n  ip address 172.16.0.1/24\nsnmp-server community ${SECRET}\n`,
  eos: `hostname lab-e1\nvrf instance RED\nusername admin secret 0 ${SECRET}\nvlan 30\ninterface Ethernet1\n   ip address 172.16.0.1/24\n`,
  junos: `system {\n    root-authentication {\n        encrypted-password "${SECRET}";\n    }\n}\nvlans {\n    LAB {\n        vlan-id 30;\n    }\n}\ninterfaces {\n    ge-0/0/0 {\n        unit 0 {\n            family inet {\n                address 172.16.0.1/24;\n            }\n        }\n    }\n}\n`,
  "junos-set": `set system root-authentication encrypted-password ${SECRET}\nset vlans LAB vlan-id 30\nset interfaces ge-0/0/0 unit 0 family inet address 172.16.0.1/24\n`,
};

function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.subnets = [{ ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "10.10.10.0/24", vlan: "10", gateway: "10.10.10.1" }];
  doc.vlans = [{ ...(blankRow("vlans", "v10") as IpPlanVlan), vlanId: "10", name: "USERS" }];
  return doc;
}

describe("check a configuration against an IP plan", () => {
  let dir = "";
  let cleanup = async () => {};
  let app: ReturnType<typeof createApp>;
  let token = "";

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    app = createApp();
    token = (await request(app).post("/api/tokens").set(json).send({ name: "read", scope: "read" })).body.token as string;
    await fs.writeFile(path.join(dir, "Lab.ipplan.json"), JSON.stringify(plan()));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanup();
  });

  const post = (body: unknown) =>
    request(app)
      .post("/api/v1/ipplans/check-config")
      .set({ ...json, Authorization: `Bearer ${token}` })
      .send(body as object);

  for (const format of Object.keys(CONFIGS) as ConfigFormat[]) {
    it(`detects ${format} and returns the Config explorer's findings with a read token`, async () => {
      const config = CONFIGS[format];
      const res = await post({ path: "Lab.ipplan.json", config });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({ path: "Lab.ipplan.json", format, addresses: 1, vlans: 1 });
      expect(res.body.findings).toEqual(checkConfigAgainstPlan(readConfigFacts(config, format), plan()));
      expect(res.body.findings.map((item: { kind: string }) => item.kind).sort()).toEqual(["no-subnet", "vlan-missing"]);
      expect(res.body.summary).toBe("Read 1 interface address and 1 VLAN. 2 differences from the plan.");
      expect(JSON.stringify(res.body)).not.toContain(SECRET);
    });
  }

  it("saves and logs nothing, and no error repeats the configuration", async () => {
    const before = (await fs.readdir(dir, { recursive: true })).sort();
    const planText = await fs.readFile(path.join(dir, "Lab.ipplan.json"), "utf8");
    const logged: string[] = [];
    for (const name of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, name).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")));
    }
    const statuses: number[] = [];
    const bodies: string[] = [];
    for (const body of [
      { path: "Lab.ipplan.json", config: CONFIGS.ios },
      { path: "Lab.ipplan.json", config: `${SECRET} is not a configuration` },
      { path: "Lab.ipplan.json", config: CONFIGS.ios, format: "panos" },
      { path: "Gone.ipplan.json", config: CONFIGS.ios },
      { path: "Lab.mmd", config: CONFIGS.ios },
      { path: "Lab.ipplan.json", config: [SECRET] },
      { path: "Lab.ipplan.json", config: SECRET.padEnd(CONFIG_CHECK_MAX_BYTES + 1, "x") },
      `{"path":"Lab.ipplan.json","config":"${SECRET}`,
    ]) {
      const res = await post(body);
      statuses.push(res.status);
      bodies.push(res.text);
    }
    expect(statuses).toEqual([200, 400, 400, 404, 400, 400, 413, 400]);
    expect(bodies.join("\n")).not.toContain("synthetic");
    expect(logged.join("\n")).not.toContain("synthetic");
    expect((await fs.readdir(dir, { recursive: true })).sort()).toEqual(before);
    expect(await fs.readFile(path.join(dir, "Lab.ipplan.json"), "utf8")).toBe(planText);
  });

  it("needs a token", async () => {
    const res = await request(app).post("/api/v1/ipplans/check-config").set(json).send({ path: "Lab.ipplan.json", config: CONFIGS.ios });
    expect(res.status).toBe(401);
  });

  it("reads a large hostile configuration without stalling", () => {
    const fill = (text: string) => text.repeat(Math.floor(CONFIG_CHECK_MAX_BYTES / text.length));
    const wide = "interface Gi1\n switchport trunk allowed vlan 1-250,300-500\n";
    const started = Date.now();
    readConfigFacts(`interface a${" ".repeat(CONFIG_CHECK_MAX_BYTES - 20)}b`, "ios");
    readConfigFacts(`interfaces {\n${fill("a {\n")}`, "junos");
    expect(readConfigFacts(fill(wide), "ios").vlans).toHaveLength(451);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  // A dot does not match a line separator, so a loose pattern retries at every space or bracket before one.
  for (const [name, format, text] of [
    ["interface", "ios", (pad: string) => `interface ${pad}a\u2028b`],
    ["VLAN name", "ios", (pad: string) => `vlan 5\n name ${pad}a\u2028b`],
    ["trunk", "ios", (pad: string) => `interface Gi1\n switchport trunk allowed vlan ${pad}1\u2028b`],
    ["Junos members", "junos", (pad: string) => `interfaces {\nge-0 {\nvlan {\nmembers ${pad}a\u2028b;\n`],
    ["Junos block", "junos", (pad: string) => `${pad.replaceAll(" ", "{#")}\u2028b`],
    ["Junos statement", "junos", (pad: string) => `${pad.replaceAll(" ", ";#")}\u2028b`],
  ] as const) {
    it(`reads a long ${name} line with a line separator quickly`, () => {
      const started = Date.now();
      readConfigFacts(text(" ".repeat(400_000)), format);
      expect(Date.now() - started).toBeLessThan(2_000);
    });
  }

  it("check-config reads a file or stdin, and exits 1 on a difference and 2 on bad usage", async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const flags = ["--url", `http://127.0.0.1:${(server.address() as AddressInfo).port}`, "--token", token];
    const run = async (args: string[], stdin?: string) => {
      let stdout = "";
      let stderr = "";
      const code = await main(["check-config", ...args, ...flags], { stdout: (chunk) => (stdout += chunk), stderr: (chunk) => (stderr += chunk), env: {}, stdin });
      return { code, stdout, stderr };
    };
    try {
      const file = path.join(dir, "lab.cfg");
      await fs.writeFile(file, CONFIGS.ios);
      const bad = await run(["Lab.ipplan.json", file]);
      expect(bad.code).toBe(1);
      expect(bad.stdout).toBe(
        `${file}:3: VLAN 30 is defined in the configuration but not in the plan.\n${file}:5: GigabitEthernet0/1: 172.16.0.1/24 is in no subnet of the plan.\nRead 1 interface address and 1 VLAN. 2 differences from the plan.\n`,
      );
      const clean = await run(["Lab.ipplan.json"], "vlan 10\n name USERS\n");
      expect(clean).toMatchObject({ code: 0, stdout: "Read 0 interface addresses and 1 VLAN. Everything matches the plan.\n" });
      const asJson = await run(["Lab.ipplan.json", "-", "--format", "junos-set", "--json"], CONFIGS["junos-set"]);
      expect(asJson.code).toBe(1);
      expect(JSON.parse(asJson.stdout)).toMatchObject({ ok: false, format: "junos-set", findings: [{ line: 2 }, { line: 3 }] });
      expect((await run([], CONFIGS.ios)).code).toBe(2);
      expect((await run([file, "Lab.ipplan.json"])).code).toBe(2);
      expect((await run(["Lab.ipplan.json", file, "--format", "panos"])).code).toBe(2);
      expect((await run(["Gone.ipplan.json", file])).code).toBe(1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
