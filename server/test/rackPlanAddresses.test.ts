import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { addressSubnet, checkHosts, rackHostContext } from "../src/ipplans/hosts.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanHost, type IpPlanSubnet } from "../src/ipplans/model.js";
import { rackPlanAddressWarnings, type PlanForRack } from "../src/ipplans/rackAddresses.js";
import { blankRow as blankRackRow, emptyRackElevation, type RackDevice, type RackElevationDocument } from "../src/racks/model.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
}

function subnet(id: string, fields: Partial<IpPlanSubnet>): IpPlanSubnet {
  return { ...(blankRow("subnets", id) as IpPlanSubnet), ...fields };
}

function host(id: string, fields: Partial<IpPlanHost>): IpPlanHost {
  return { ...(blankRow("hosts", id) as IpPlanHost), ...fields };
}

function device(id: string, fields: Partial<RackDevice>): RackDevice {
  return { ...(blankRackRow("devices", id) as RackDevice), ...fields };
}

/** A lab rack with three switches and their management addresses. */
function labRack(): RackElevationDocument {
  const doc = emptyRackElevation("Lab");
  doc.devices = [
    device("d1", { name: "lab-sw-1", mgmtAddress: "10.40.0.11" }),
    device("d2", { name: "lab-sw-2", mgmtAddress: "10.40.0.12/24" }),
    device("d3", { name: "lab-sw-3", mgmtAddress: "192.0.2.50" }),
    device("d4", { name: "lab-pp-1", mgmtAddress: "" }),
    device("d5", { name: "", mgmtAddress: "not an address" }),
  ];
  return doc;
}

function labPlan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab plan");
  doc.subnets = [subnet("s1", { prefix: "10.40.0.0/24", name: "Lab mgmt" }), subnet("s2", { prefix: "10.50.0.0/24", vrf: "OOB" })];
  return doc;
}

describe("plan hosts against rack management addresses", () => {
  it("flags a management row whose device has another address in a linked rack", () => {
    const doc = labPlan();
    doc.hosts = [
      host("h1", { address: "10.40.0.21", device: "LAB-SW-1", interface: "Mgmt0", role: "Management" }),
      host("h2", { address: "10.40.0.99", device: "lab-sw-1", interface: "Eth1" }),
      host("h3", { address: "10.40.0.12", device: "lab-sw-2", role: "Management" }),
      host("h4", { address: "10.40.0.30", device: "lab-sw-3" }),
      host("h5", { address: "10.40.0.31", device: "lab-sw-3" }),
      host("h6", { address: "10.40.0.40", device: "lab-pp-1" }),
    ];
    const messages = checkHosts(doc, rackHostContext([labRack()]))
      .filter((warning) => warning.message.includes("management address"))
      .map((warning) => `${warning.rowId}:${warning.column}:${warning.message}`);
    expect(messages).toEqual([
      "h1:address:10.40.0.21: device LAB-SW-1 has management address 10.40.0.11 in a linked rack elevation.",
      "h4:address:10.40.0.30: device lab-sw-3 has management address 192.0.2.50 in a linked rack elevation.",
    ]);
  });

  it("passes a device when any of its rows holds the address, and checks nothing without links", () => {
    const doc = labPlan();
    doc.hosts = [
      host("h1", { address: "10.40.0.99", device: "lab-sw-1", role: "Management" }),
      host("h2", { address: "10.40.0.11/24", device: "lab-sw-1", interface: "Eth1" }),
    ];
    expect(checkHosts(doc, rackHostContext([labRack()])).filter((warning) => warning.message.includes("management address"))).toEqual([]);
    doc.hosts = [host("h1", { address: "10.40.0.99", device: "lab-sw-1", role: "Management" })];
    expect(rackHostContext([])).toEqual({});
    expect(checkHosts(doc, rackHostContext([])).filter((warning) => warning.message.includes("management address"))).toEqual([]);
  });

  it("finds the subnet for an address in any VRF", () => {
    const { subnets } = labPlan();
    expect(addressSubnet(subnets, "10.40.0.11")?.id).toBe("s1");
    expect(addressSubnet(subnets, "10.50.0.7/24")?.id).toBe("s2");
    expect(addressSubnet(subnets, "192.0.2.1")).toBeNull();
    expect(addressSubnet(subnets, "nope")).toBeNull();
  });
});

describe("rack devices against linking plans", () => {
  it("warns about an address outside every plan subnet and one another device uses", () => {
    const plan = labPlan();
    plan.hosts = [
      host("h1", { address: "10.40.0.12", device: "core-1" }),
      host("h2", { address: "10.40.0.11", device: "LAB-SW-1" }),
      host("h3", { address: "10.40.0.11", device: "" }),
    ];
    const plans: PlanForRack[] = [{ path: "Plans/Lab.ipplan.json", name: "Lab plan", subnets: plan.subnets, hosts: plan.hosts }];
    expect(rackPlanAddressWarnings(labRack().devices, plans)).toEqual([
      {
        deviceId: "d2",
        planPath: "Plans/Lab.ipplan.json",
        planName: "Lab plan",
        message: "lab-sw-2: management address 10.40.0.12 is used by core-1 in IP plan Lab plan.",
      },
      {
        deviceId: "d3",
        planPath: "Plans/Lab.ipplan.json",
        planName: "Lab plan",
        message: "lab-sw-3: management address 192.0.2.50 is in no subnet of IP plan Lab plan.",
      },
    ]);
    expect(rackPlanAddressWarnings(labRack().devices, [])).toEqual([]);
  });
});

describe("rack and plan addresses on disk", () => {
  let cleanup: () => Promise<void> = async () => {};
  let api: ReturnType<typeof app>;

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    api = app();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("lists the plans that link a rack elevation and adds both checks to the automation API", async () => {
    expect((await request(api).put("/api/racks/file").set(json).send({ path: "Lab.racks.json", document: labRack() })).status).toBeLessThan(300);
    const linked = labPlan();
    linked.rackElevations = ["Lab.racks.json"];
    linked.hosts = [host("h1", { address: "10.40.0.21", device: "lab-sw-1", role: "Management" })];
    expect((await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab.ipplan.json", document: linked })).status).toBe(200);
    expect((await request(api).put("/api/ipplans/file").set(json).send({ path: "Other.ipplan.json", document: labPlan() })).status).toBe(200);

    const listed = await request(api).get("/api/racks/ipplans").query({ path: "Lab.racks.json" }).set("Host", HOST);
    expect(listed.status).toBe(200);
    expect(listed.body.plans.map((plan: PlanForRack) => [plan.path, plan.name])).toEqual([["Lab.ipplan.json", "Lab plan"]]);
    expect((await request(api).get("/api/racks/ipplans").set("Host", HOST)).status).toBe(400);
    expect((await request(api).get("/api/racks/ipplans").query({ path: "Lab.ipplan.json" }).set("Host", HOST)).status).toBe(400);

    const created = await request(api).post("/api/tokens").set(json).send({ name: "reader", scope: "read" });
    const auth = `Bearer ${created.body.token as string}`;
    const rackCheck = await request(api).get("/api/v1/racks/check").query({ path: "Lab.racks.json" }).set("Host", HOST).set("Authorization", auth);
    expect(rackCheck.status).toBe(200);
    expect(rackCheck.body.warnings).toContainEqual({
      table: "devices",
      rowId: "d3",
      message: "lab-sw-3: management address 192.0.2.50 is in no subnet of IP plan Lab plan.",
    });
    const planCheck = await request(api).get("/api/v1/ipplans/check").query({ path: "Lab.ipplan.json" }).set("Host", HOST).set("Authorization", auth);
    expect(planCheck.status).toBe(200);
    expect((planCheck.body.warnings as { message: string }[]).map((warning) => warning.message)).toContain(
      "10.40.0.21: device lab-sw-1 has management address 10.40.0.11 in a linked rack elevation.",
    );
  });
});
