import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap } from "../src/cableMap/model.js";
import { emptyIpPlan } from "../src/ipplans/model.js";
import { emptyRackElevation } from "../src/racks/model.js";
import { blankStep, emptyRunbook, type RunbookDocument } from "../src/runbooks/model.js";
import { rewriteStepTargets, stepTargetPath, stepsTargeting } from "../src/runbooks/targets.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
}

function runbook(targets: { task: string; target: string }[]): RunbookDocument {
  const doc = emptyRunbook("Core swap");
  doc.steps = targets.map((item, index) => ({ ...blankStep(`s${index + 1}`), task: item.task, target: item.target }));
  return doc;
}

describe("runbook step targets", () => {
  it("reads a library path and leaves free text alone", () => {
    expect(stepTargetPath("Sites/Core.mmd")).toBe("Sites/Core.mmd");
    expect(stepTargetPath(" Sites\\Campus.cablemap.json ")).toBe("Sites/Campus.cablemap.json");
    expect(stepTargetPath("Hall.racks.json")).toBe("Hall.racks.json");
    expect(stepTargetPath("core-sw-01")).toBeNull();
    expect(stepTargetPath("CHG0012345")).toBeNull();
    expect(stepTargetPath("/etc/Core.mmd")).toBeNull();
    expect(stepTargetPath("C:/Core.mmd")).toBeNull();
    expect(stepTargetPath("../Core.mmd")).toBeNull();
    expect(stepTargetPath("Sites/./Core.mmd")).toBeNull();
    expect(stepTargetPath("Sites//Core.mmd")).toBeNull();
    expect(stepTargetPath(".mmd")).toBeNull();
    expect(stepTargetPath("Old.runbook.json")).toBeNull();
  });

  it("lists the steps that target a document, with case ignored", () => {
    const doc = runbook([
      { task: "Drain uplinks", target: "Sites/Core.mmd" },
      { task: "Swap chassis", target: "core-sw-01" },
      { task: "Check map", target: "sites/core.MMD" },
    ]);
    expect(stepsTargeting(doc, "Sites/Core.mmd")).toEqual([
      { stepId: "s1", number: 1, label: "Step 1", task: "Drain uplinks" },
      { stepId: "s3", number: 3, label: "Step 3", task: "Check map" },
    ]);
    doc.steps[2].phase = "Validation";
    expect(stepsTargeting(doc, "Sites/Core.mmd")[1]).toEqual({ stepId: "s3", number: 1, label: "Validation 1", task: "Check map" });
    expect(stepsTargeting(doc, "Sites/Edge.mmd")).toEqual([]);
  });

  it("rewrites the targets a rename moves, and nothing else", () => {
    const doc = runbook([
      { task: "A", target: "Sites/Core.mmd" },
      { task: "B", target: "Sites/Edge/Hall.racks.json" },
      { task: "C", target: "core-sw-01" },
    ]);
    expect(rewriteStepTargets(doc, "Sites/Core.mmd", "Sites/Core 2.mmd", false)?.steps.map((step) => step.target)).toEqual([
      "Sites/Core 2.mmd",
      "Sites/Edge/Hall.racks.json",
      "core-sw-01",
    ]);
    expect(rewriteStepTargets(doc, "Sites", "Campus", true)?.steps.map((step) => step.target)).toEqual([
      "Campus/Core.mmd",
      "Campus/Edge/Hall.racks.json",
      "core-sw-01",
    ]);
    expect(rewriteStepTargets(doc, "Other.mmd", "Moved.mmd", false)).toBeNull();
  });
});

describe("runbook step targets on disk", () => {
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

  async function seed() {
    expect((await request(api).put("/api/file").set(json).send({ path: "Sites/Core.mmd", content: "flowchart LR\n  a --> b\n" })).status).toBe(200);
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Sites/Campus.cablemap.json", document: emptyCableMap("Campus") })).status).toBe(200);
    expect((await request(api).put("/api/racks/file").set(json).send({ path: "Sites/Hall.racks.json", document: emptyRackElevation("Hall") })).status).toBeLessThan(300);
    expect((await request(api).put("/api/ipplans/file").set(json).send({ path: "Sites/Lab.ipplan.json", document: emptyIpPlan("Lab") })).status).toBeLessThan(300);
    const doc = runbook([
      { task: "Drain uplinks", target: "Sites/Core.mmd" },
      { task: "Re-patch", target: "Sites/Campus.cablemap.json" },
      { task: "Rack the new chassis", target: "Sites/Hall.racks.json" },
      { task: "Assign management address", target: "Sites/Lab.ipplan.json" },
      { task: "Reboot", target: "core-sw-01" },
    ]);
    expect((await request(api).put("/api/runbooks/file").set(json).send({ path: "Changes/Swap.runbook.json", document: doc })).status).toBe(200);
  }

  it("lists the library documents a step can target", async () => {
    await seed();
    const res = await request(api).get("/api/runbooks/targets").set("Host", HOST);
    expect(res.status).toBe(200);
    expect(res.body.targets).toEqual([
      "Sites/Campus.cablemap.json",
      "Sites/Core.mmd",
      "Sites/Hall.racks.json",
      "Sites/Lab.ipplan.json",
    ]);
  });

  it("lists the runbooks that target a document in each Where used", async () => {
    await seed();
    const swap = (task: string, number: number) => [
      { path: "Changes/Swap.runbook.json", name: "Core swap", steps: [{ stepId: `s${number}`, number, label: `Step ${number}`, task }] },
    ];
    const plan = await request(api).get("/api/ipplans/usage").query({ path: "Sites/Lab.ipplan.json" }).set("Host", HOST);
    expect(plan.status).toBe(200);
    expect(plan.body.runbooks).toEqual(swap("Assign management address", 4));
    const map = await request(api).get("/api/cablemaps/usage").query({ path: "Sites/Campus.cablemap.json" }).set("Host", HOST);
    expect(map.body.runbooks).toEqual(swap("Re-patch", 2));
    const rack = await request(api).get("/api/racks/cablemaps").query({ path: "Sites/Hall.racks.json" }).set("Host", HOST);
    expect(rack.body.runbooks).toEqual(swap("Rack the new chassis", 3));
  });

  it("asks before a rename, then rewrites the step targets", async () => {
    await seed();
    const asks = await request(api).patch("/api/rename").set(json).send({ from: "Sites/Core.mmd", to: "Sites/Core 2.mmd" });
    expect(asks.status).toBe(409);
    expect(asks.body.code).toBe("links");
    expect(asks.body.files).toContain("Changes/Swap.runbook.json");

    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Sites/Core.mmd", to: "Sites/Core 2.mmd", updateLinks: true });
    expect(renamed.status).toBe(200);
    expect(renamed.body.updated).toContain("Changes/Swap.runbook.json");
    let read = await request(api).get("/api/runbooks/file").query({ path: "Changes/Swap.runbook.json" }).set("Host", HOST);
    expect(read.body.document.steps.map((step: { target: string }) => step.target)).toEqual([
      "Sites/Core 2.mmd",
      "Sites/Campus.cablemap.json",
      "Sites/Hall.racks.json",
      "Sites/Lab.ipplan.json",
      "core-sw-01",
    ]);

    const moved = await request(api).patch("/api/rename").set(json).send({ from: "Sites", to: "Campus", updateLinks: true });
    expect(moved.status).toBe(200);
    read = await request(api).get("/api/runbooks/file").query({ path: "Changes/Swap.runbook.json" }).set("Host", HOST);
    expect(read.body.document.steps.map((step: { target: string }) => step.target)).toEqual([
      "Campus/Core 2.mmd",
      "Campus/Campus.cablemap.json",
      "Campus/Hall.racks.json",
      "Campus/Lab.ipplan.json",
      "core-sw-01",
    ]);
  });

  it("does not ask when no step targets the renamed document", async () => {
    await seed();
    expect((await request(api).put("/api/file").set(json).send({ path: "Other.mmd", content: "flowchart LR\n  x\n" })).status).toBe(200);
    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Other.mmd", to: "Other 2.mmd" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.updated).toEqual([]);
  });
});
