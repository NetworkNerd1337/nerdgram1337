import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap } from "../src/cableMap/model.js";
import { emptyIpPlan } from "../src/ipplans/model.js";
import { emptyRackElevation } from "../src/racks/model.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
}

async function issueToken(server: ReturnType<typeof app>, scope: "read" | "read-write"): Promise<string> {
  const created = await request(server).post("/api/tokens").set("Host", HOST).set("Content-Type", "application/json").send({ name: scope, scope });
  expect(created.status).toBe(201);
  return created.body.token as string;
}

type FoundBody = {
  query: string;
  as: string;
  truncated: boolean;
  documents: { kind: string; path: string; name: string; more: number; matches: { where: string; field: string; relation: string; target?: unknown }[] }[];
};

describe("finding a value across the library", () => {
  let dir = "";
  let cleanup = async () => {};
  let server: ReturnType<typeof app>;

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    server = app();
    await fs.mkdir(path.join(dir, "Sites"), { recursive: true });
    await fs.writeFile(
      path.join(dir, "Sites", "Campus.mmd"),
      "flowchart LR\n  core[core-sw1<br/>10.20.30.1] --> edge[edge-sw1]\n  %% nerdgram:tag core vlan:30\n",
    );
    const plan = emptyIpPlan("Campus plan");
    plan.subnets = [{ ...(plan.subnets[0] ?? {}), id: "s1", prefix: "10.20.30.0/24", name: "Users", vlan: "30" } as (typeof plan.subnets)[number]];
    await fs.writeFile(path.join(dir, "Sites", "Campus.ipplan.json"), JSON.stringify(plan));
    const cables = emptyCableMap("Core cables");
    cables.runs = [{ ...(cables.runs[0] as (typeof cables.runs)[number]), id: "r1", label: "C-12", circuit: "CKT-1001" }];
    await fs.writeFile(path.join(dir, "Core.cablemap.json"), JSON.stringify(cables));
    const racks = emptyRackElevation("Row A");
    await fs.writeFile(path.join(dir, "Row-A.racks.json"), JSON.stringify(racks));
    await fs.writeFile(path.join(dir, "Broken.ipplan.json"), "{ not json");
  });

  afterEach(async () => {
    await cleanup();
  });

  it("finds an address in a subnet and a diagram line on the browser route", async () => {
    const res = await request(server).get("/api/find").query({ q: "10.20.30.7" }).set("Host", HOST);
    expect(res.status).toBe(200);
    const body = res.body as FoundBody;
    expect(body.as).toBe("address");
    expect(body.documents.map((doc) => `${doc.kind} ${doc.path}`)).toEqual(["ipplan Sites/Campus.ipplan.json"]);
    expect(body.documents[0]!.matches[0]).toMatchObject({ where: "Subnet 10.20.30.0/24", field: "Prefix", relation: "contains" });
  });

  it("finds a prefix in diagrams and IP plans, and VLAN 30 in both", async () => {
    const prefix = (await request(server).get("/api/find").query({ q: "10.20.0.0/16" }).set("Host", HOST)).body as FoundBody;
    expect(prefix.documents.map((doc) => doc.path)).toEqual(["Sites/Campus.mmd", "Sites/Campus.ipplan.json"]);
    expect(prefix.documents[0]!.matches[0]).toMatchObject({ where: "Line 2", target: { line: 2 } });
    const vlan = (await request(server).get("/api/find").query({ q: "vlan:30" }).set("Host", HOST)).body as FoundBody;
    expect(vlan.as).toBe("vlan");
    expect(vlan.documents.map((doc) => doc.path)).toEqual(["Sites/Campus.mmd", "Sites/Campus.ipplan.json"]);
  });

  it("filters by kind and links a cable run match to its Cable ID", async () => {
    const res = await request(server).get("/api/find").query({ q: "ckt-1001", kinds: "cablemap" }).set("Host", HOST);
    expect(res.status).toBe(200);
    expect((res.body as FoundBody).documents).toEqual([
      {
        kind: "cablemap",
        path: "Core.cablemap.json",
        name: "Core cables",
        more: 0,
        matches: [{ where: "Cable C-12", field: "Circuit", value: "CKT-1001", relation: "equal", target: { cable: "C-12" } }],
      },
    ]);
  });

  it("refuses a missing, short, long, or unknown-kind query with a code", async () => {
    const missing = await request(server).get("/api/find").set("Host", HOST);
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBeTruthy();
    expect((await request(server).get("/api/find").query({ q: "a" }).set("Host", HOST)).status).toBe(400);
    expect((await request(server).get("/api/find").query({ q: "x".repeat(201) }).set("Host", HOST)).status).toBe(400);
    const kinds = await request(server).get("/api/find").query({ q: "core", kinds: "spreadsheets" }).set("Host", HOST);
    expect(kinds.status).toBe(400);
    expect(JSON.stringify(kinds.body)).not.toContain(dir);
  });

  it("serves GET /api/v1/find with a read token and refuses no token", async () => {
    const reader = await issueToken(server, "read");
    const res = await request(server).get("/api/v1/find").query({ q: "core-sw1" }).set("Host", HOST).set("Authorization", `Bearer ${reader}`);
    expect(res.status).toBe(200);
    expect((res.body as FoundBody).documents.map((doc) => doc.path)).toEqual(["Sites/Campus.mmd"]);
    const anonymous = await request(server).get("/api/v1/find").query({ q: "core-sw1" }).set("Host", HOST);
    expect(anonymous.status).toBe(401);
  });
});
