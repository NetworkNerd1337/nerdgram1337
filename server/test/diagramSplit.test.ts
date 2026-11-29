import { describe, expect, it } from "vitest";
import { importDiagramData } from "../src/diagramData.js";
import { planDiagramSplit } from "../src/diagramSplit.js";

const csv = `localDevice,localPort,remoteDevice,remotePort,diagram
core-rtr,Gi0/0,dist-a,Gi0/1,Core
dist-a,Gi0/1,core-rtr,Gi0/0,Access
dist-a,Gi0/2,access-sw,Gi0/1,Access
access-sw,Gi0/1,dist-a,Gi0/2,Access
`;

describe("diagram split plan", () => {
  it("groups devices by the diagram field and links the files with relative clicks", () => {
    const imported = importDiagramData({ text: csv, format: "csv" });
    expect(imported.errors).toEqual([]);
    const built = planDiagramSplit(imported.model, { overviewPath: "Campus.mmd", existingPaths: [] });
    expect(built.plan.mode).toBe("data");
    expect(built.plan.ready).toBe(true);
    expect(built.plan.files.map((file) => file.path).sort()).toEqual(["Access.mmd", "Campus.mmd", "Core.mmd"]);
    const core = built.files.find((file) => file.path === "Core.mmd");
    const access = built.files.find((file) => file.path === "Access.mmd");
    const overview = built.files.find((file) => file.path === "Campus.mmd");
    expect(overview?.body).toContain('click ');
    expect(overview?.body).toMatch(/click \S+ "Core\.mmd"/);
    expect(overview?.body).toMatch(/click \S+ "Access\.mmd"/);
    expect(overview?.body).not.toContain("nerdgram:");
    expect(core?.body).toMatch(/click \S+ "Access\.mmd"/);
    expect(access?.body).toMatch(/click \S+ "Core\.mmd"/);
  });

  it("names a missing field, a conflict, an invalid name, and a file that already exists", () => {
    const missing = importDiagramData({
      text: "localDevice,remoteDevice,diagram\ncore,dist,Core\ndist,edge,\n",
      format: "csv",
    });
    const missingPlan = planDiagramSplit(missing.model, { overviewPath: "Campus.mmd" });
    expect(missingPlan.plan.ready).toBe(false);
    expect(missingPlan.plan.problems.some((item) => item.message.includes("edge") && item.fix.includes("diagram name"))).toBe(true);
    expect(missingPlan.files).toEqual([]);

    const conflict = importDiagramData({
      text: "localDevice,remoteDevice,diagram\ncore,dist,Core\ncore,edge,Access\n",
      format: "csv",
    });
    const conflictPlan = planDiagramSplit(conflict.model, { overviewPath: "Campus.mmd" });
    expect(conflictPlan.plan.problems.some((item) => item.message.includes("already in Core") && item.fix.includes("every row"))).toBe(true);

    const invalid = importDiagramData({
      text: "localDevice,remoteDevice,diagram\ncore,dist,Core/Site\n",
      format: "csv",
    });
    const invalidPlan = planDiagramSplit(invalid.model, { overviewPath: "Campus.mmd" });
    expect(invalidPlan.plan.problems.some((item) => item.message.includes("cannot use") && item.fix.includes("hyphens"))).toBe(true);

    const collision = planDiagramSplit(importDiagramData({ text: csv, format: "csv" }).model, {
      overviewPath: "Campus.mmd",
      existingPaths: ["Core.mmd"],
    });
    expect(collision.plan.problems.some((item) => item.message.includes("Core.mmd is already") && item.fix.includes("will not replace"))).toBe(true);
    expect(collision.files).toEqual([]);
  });

  it("proposes a split from the neighbor count and writes nothing until it is accepted", () => {
    const lines = ["localDevice,remoteDevice", ...Array.from({ length: 3 }, (_, index) => `hub,leaf-${index}`)];
    const imported = importDiagramData({ text: lines.join("\n"), format: "csv" });
    const proposed = planDiagramSplit(imported.model, { overviewPath: "Campus.mmd", threshold: 3 });
    expect(proposed.plan.mode).toBe("proposed");
    expect(proposed.plan.ready).toBe(false);
    expect(proposed.files).toEqual([]);
    expect(proposed.plan.note).toContain("proposes");
    const accepted = planDiagramSplit(imported.model, {
      overviewPath: "Campus.mmd",
      threshold: 3,
      acceptProposal: true,
      childName: "Leaves",
    });
    expect(accepted.plan.ready).toBe(true);
    expect(accepted.files.map((file) => file.path).sort()).toEqual(["Campus.mmd", "Leaves.mmd"]);
    expect(accepted.files.find((file) => file.path === "Campus.mmd")?.body).toContain('"Leaves.mmd"');
  });
});
