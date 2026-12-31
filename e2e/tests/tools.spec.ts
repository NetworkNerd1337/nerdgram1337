import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "@playwright/test";
import { dialog, expect, itemAction, newDocument, saved, test, type App } from "./app.js";

/** Type into a table cell and leave it, as someone filling in the row does. */
async function cell(page: Page, column: string, value: string): Promise<void> {
  const input = page.getByLabel(new RegExp(`^${column} for `)).first();
  await input.fill(value);
  await input.press("Tab");
}

test("T1 a cable run typed into the schedule is saved, and can be traced", { tag: "@quick" }, async ({ page, app }) => {
  await newDocument(page, "cables", "Lab cables");
  await page.getByRole("button", { name: "Add row" }).click();
  await cell(page, "Cable ID", "LAB-001");
  await cell(page, "Source rack", "R01");
  await cell(page, "Destination rack", "R02");
  await saved(page, app, "Lab cables.cablemap.json", "LAB-001", "R01", "R02");
  await page.reload();
  await expect(page.getByLabel(/^Cable ID for /)).toHaveValue("LAB-001");
  await page.getByRole("tab", { name: "Trace a cable" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("LAB-001");
});

test("T2 a circuit typed into the inventory is saved and counted", async ({ page, app }) => {
  await newDocument(page, "circuits", "Lab circuits");
  await page.getByRole("button", { name: "Add row" }).click();
  await cell(page, "Circuit ID", "CKT-1001");
  await cell(page, "Carrier", "Example Telecom");
  await expect(page.getByText(/^1 circuit, .*1 carrier/)).toBeVisible();
  await saved(page, app, "Lab circuits.circuits.json", "CKT-1001", "Example Telecom");
  await page.reload();
  await expect(page.getByLabel(/^Circuit ID for /)).toHaveValue("CKT-1001");
});

test("T3 a device added to a rack is drawn in the elevation", async ({ page, app }) => {
  await newDocument(page, "racks", "Lab racks");
  await page.getByRole("tab", { name: "Devices" }).click();
  await page.getByRole("button", { name: "Add device" }).click();
  await cell(page, "Name", "lab-sw-1");
  await cell(page, "Rack", "R01");
  await cell(page, "Position \\(U\\)", "10");
  await saved(page, app, "Lab racks.racks.json", "lab-sw-1");
  await page.getByRole("tab", { name: "Elevation" }).click();
  await expect(page.getByRole("img", { name: "Lab racks rack elevation" })).toContainText("lab-sw-1");
});

test("T4 a subnet typed into an IP plan is saved, and an overlap is asked about first", async ({ page, app }) => {
  await newDocument(page, "ipplans", "Lab plan");
  await page.getByRole("tab", { name: "Subnets" }).click();
  await cell(page, "Prefix", "192.0.2.0/24");
  await cell(page, "Name", "Lab users");
  await saved(page, app, "Lab plan.ipplan.json", "192.0.2.0/24", "Lab users");
  await page.getByRole("button", { name: "Add subnet" }).click();
  await page.getByLabel(/^Prefix for /).nth(1).fill("192.0.2.128/25");
  await page.getByLabel(/^Prefix for /).nth(1).press("Tab");
  const ask = dialog(page, "Allow this overlap?");
  await expect(ask).toContainText("192.0.2.0/24 and 192.0.2.128/25 overlap");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel(/^Prefix for /).nth(1)).toHaveValue("192.0.3.0/24");
});

test("T5 a change runbook keeps its record and its steps", async ({ page, app }) => {
  await newDocument(page, "runbooks", "Lab change");
  await page.getByLabel("Change number").fill("CHG0001234");
  await page.getByLabel("Change number").press("Tab");
  await page.getByRole("tab", { name: "Steps" }).click();
  await page.getByRole("button", { name: "Add row" }).click();
  await cell(page, "Task", "Move the uplink");
  await expect(page.getByText("1 step, 0 done")).toBeVisible();
  await saved(page, app, "Lab change.runbook.json", "CHG0001234", "Move the uplink");
});

test("T6 Impact view shows what depends on a rack device", async ({ page, app }) => {
  await newDocument(page, "racks", "Lab racks");
  await page.getByRole("tab", { name: "Devices" }).click();
  await page.getByRole("button", { name: "Add device" }).click();
  await cell(page, "Name", "lab-sw-1");
  await cell(page, "Rack", "R01");
  await saved(page, app, "Lab racks.racks.json", "lab-sw-1", '"rack":"R01"');
  await page.goto("/impact");
  await page.getByRole("searchbox").fill("lab-sw-1");
  await page.getByRole("main").getByRole("button", { name: /lab-sw-1/ }).or(page.getByRole("main").getByRole("link", { name: /lab-sw-1/ })).first().click();
  await expect(page.getByRole("main")).toContainText("Lab racks");
});

/** Two sites in one circuit inventory, as a company that keeps one list has it. */
async function sharedCircuits(app: App): Promise<void> {
  const circuit = (id: string, circuitId: string, aSite: string) => ({ id, circuitId, carrier: "Example Telecom", aSite });
  const document = { kind: "nerdgram.circuits", version: 1, name: "Carriers", circuits: [circuit("c1", "CKT-A1", "Lab A"), circuit("c2", "CKT-B1", "Lab B")] };
  await app.api("PUT", "/api/circuits/file", { path: "Shared/Carriers.circuits.json", document });
}

test("T7 a site package is built from the library, and shows a linked document's latest version", async ({ page, app }) => {
  await sharedCircuits(app);
  await newDocument(page, "sites", "Lab A");
  await page.getByLabel("Site name").fill("Lab A");
  await page.getByRole("button", { name: "Add documents" }).first().click();
  const picker = dialog(page, "Add documents");
  await picker.getByRole("checkbox", { name: /^Start/ }).check();
  await picker.getByRole("checkbox", { name: /^Carriers/ }).check();
  await picker.getByRole("button", { name: "Add 2 documents" }).click();
  await expect(page.getByRole("link", { name: "CKT-B1" })).toBeVisible();

  await page.getByRole("button", { name: "Only this site's rows" }).click();
  const rows = dialog(page, "Include from Carriers");
  await expect(rows.getByRole("status")).toContainText("1 of 2 circuits");
  await rows.getByRole("button", { name: "Save choice" }).click();
  await expect(page.getByRole("link", { name: "CKT-A1" })).toBeVisible();
  await expect(page.getByRole("link", { name: "CKT-B1" })).toHaveCount(0);
  await saved(page, app, "Lab A.site.json", "Start.mmd", "Shared/Carriers.circuits.json", '"match":["Lab A"]');

  // The inventory changes in its own editor. The site page has it after Back.
  await page.getByRole("link", { name: "CKT-A1" }).click();
  await page.getByLabel(/^Bandwidth for /).first().fill("10 Gbps");
  await page.getByLabel(/^Bandwidth for /).first().press("Tab");
  await saved(page, app, "Shared/Carriers.circuits.json", "10 Gbps");
  await page.goBack();
  await expect(page.getByRole("region", { name: "Circuits", exact: true })).toContainText("10 Gbps");
  expect(await app.read("Lab A.site.json")).not.toContain("10 Gbps");

  // From a document's own menu, into a package that has it already.
  await page.goto("/");
  await itemAction(page, "Start", "Add to site package");
  const add = dialog(page, "Add to site package");
  await add.getByRole("radio", { name: /^Lab A/ }).check();
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Start is already in Lab A.")).toBeVisible();
});

test("T8 an exported site package opens without NerdGram, and holds only the site's rows", async ({ page, app }) => {
  await sharedCircuits(app);
  const rows = { match: ["Lab A"], add: [], omit: [], vlans: [] };
  const document = { kind: "nerdgram.site", version: 1, name: "Lab A", links: [{ path: "Start.mmd" }, { path: "Shared/Carriers.circuits.json", rows }, { path: "Gone.mmd" }] };
  await app.api("PUT", "/api/sites/file", { path: "Lab A.site.json", document });
  await page.goto("/tools/sites/edit/Lab%20A.site.json");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: /^\.zip or \.tar\.gz/ }).click();
  const box = dialog(page, "Export site package");
  await expect(box.getByRole("alert")).toContainText("Gone: This document is not in the library.");
  await expect(box.getByRole("row", { name: /Carriers/ })).toContainText("1 of 2 circuits");
  await box.getByRole("radio", { name: ".tar.gz" }).check();
  const started = page.waitForEvent("download");
  await box.getByRole("button", { name: "Export anyway" }).click();
  const file = await started;
  expect(file.suggestedFilename()).toBe("Lab A.tar.gz");

  const folder = await mkdtemp(path.join(os.tmpdir(), "nerdgram-e2e-site-"));
  try {
    execFileSync("tar", ["-xzf", await file.path(), "-C", folder]);
    const root = path.join(folder, "Lab A");
    expect(await readFile(path.join(root, "documents/Start.mmd"), "utf8")).toBe(await app.read("Start.mmd"));
    expect((await readFile(path.join(root, "documents/Start.pdf"))).subarray(0, 5).toString()).toBe("%PDF-");
    const circuits = await readFile(path.join(root, "documents/Shared/Carriers.circuits.json"), "utf8");
    expect(circuits).toContain("CKT-A1");
    expect(circuits).not.toContain("Lab B");
    await page.goto(pathToFileURL(path.join(root, "index.html")).href);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Lab A");
    await expect(page.locator("body")).toContainText("CKT-A1");
    await expect(page.locator("body")).not.toContainText("CKT-B1");
    await page.locator('a[href="documents/Start.html"]').click();
    await expect(page.locator("svg").filter({ hasText: "Core switch" })).toBeVisible();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("T9 a changed circuit ID or VLAN reaches the cable maps and racks that use it", async ({ page, app }) => {
  const run = { id: "r1", label: "LAB-001", circuit: "CKT-1001", source: {}, destination: {} };
  await app.api("PUT", "/api/cablemaps/file", { path: "Lab cables.cablemap.json", document: { kind: "nerdgram.cablemap", version: 1, name: "Lab cables", runs: [run] } });
  const circuits = (name: string) => ({ kind: "nerdgram.circuits", version: 1, name, circuits: [{ id: "c1", circuitId: "CKT-1001" }] });
  await app.api("PUT", "/api/circuits/file", { path: "Lab circuits.circuits.json", document: circuits("Lab circuits") });
  // The change is typed before the page has its edit lock.
  await page.route("**/api/lock", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  }, { times: 1 });
  await page.goto("/tools/circuits/edit/Lab%20circuits.circuits.json");
  await cell(page, "Circuit ID", "CKT-2002");
  const ask = dialog(page, "CKT-1001 is used in 1 document");
  await expect(ask).toContainText("Cable map · 1 cable run");
  await ask.getByRole("button", { name: "Update 1 document" }).click();
  await expect(page.getByText("Updated 1 document: Lab cables.cablemap.json.")).toBeVisible();
  expect(await app.read("Lab cables.cablemap.json")).toContain("CKT-2002");

  // Two plans link the rack elevation, so it starts unchecked and says why.
  const port = { id: "p1", rack: "R01", device: "lab-sw-1", name: "Gi1/0/1", taggedVlans: "20-30" };
  await app.api("PUT", "/api/racks/file", { path: "Lab racks.racks.json", document: { kind: "nerdgram.racks", version: 1, name: "Lab racks", ports: [port] } });
  for (const name of ["Lab plan", "Other plan"]) {
    const document = { kind: "nerdgram.ipplan", version: 1, name, rackElevations: ["Lab racks.racks.json"], vlans: [{ id: "v1", vlanId: "25" }] };
    await app.api("PUT", "/api/ipplans/file", { path: `${name}.ipplan.json`, document });
  }
  await page.goto("/tools/ipplans/edit/Lab%20plan.ipplan.json");
  await page.getByRole("tab", { name: "VLANs" }).click();
  await cell(page, "VLAN ID", "125");
  const vlan = dialog(page, "VLAN 25 is used in 1 document");
  await expect(vlan).toContainText("Rack elevation · 1 port · Also linked by Other plan");
  await expect(vlan.getByRole("button", { name: "Update documents" })).toBeDisabled();
  await vlan.getByRole("checkbox", { name: /^Lab racks/ }).check();
  await vlan.getByRole("button", { name: "Update 1 document" }).click();
  await expect(page.getByText("Updated 1 document: Lab racks.racks.json.")).toBeVisible();
  expect(await app.read("Lab racks.racks.json")).toContain("20-24,26-30,125");

  // An ID changed before the library has been read waits for the answer, and is then asked about.
  let answer = () => {};
  const reading = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/circuits/usage?*", async (route) => {
    await reading;
    await route.continue();
  });
  await page.goto("/tools/circuits/edit/Lab%20circuits.circuits.json");
  await cell(page, "Circuit ID", "CKT-3003");
  await expect(dialog(page, "Checking where CKT-2002 is used")).toBeVisible();
  expect(await app.read("Lab circuits.circuits.json")).toContain("CKT-2002");
  answer();
  await expect(dialog(page, "CKT-2002 is used in 1 document")).toBeVisible();
});

test("T10 a site package links its own documents, and their checks then run", async ({ page, app }) => {
  const racks = {
    kind: "nerdgram.racks",
    version: 1,
    name: "Lab racks",
    racks: [{ id: "r1", name: "R01" }],
    devices: [{ id: "d1", name: "lab-sw-1", rack: "R01", position: "10", mgmtAddress: "192.0.2.10" }],
  };
  await app.api("PUT", "/api/racks/file", { path: "Lab racks.racks.json", document: racks });
  await app.api("PUT", "/api/ipplans/file", { path: "Lab plan.ipplan.json", document: { kind: "nerdgram.ipplan", version: 1, name: "Lab plan", subnets: [{ id: "s1", prefix: "198.51.100.0/24" }] } });
  await app.api("PUT", "/api/cablemaps/file", {
    path: "Lab cables.cablemap.json",
    document: { kind: "nerdgram.cablemap", version: 1, name: "Lab cables", runs: [{ id: "c1", label: "LAB-001", source: { rack: "R01" }, destination: {} }] },
  });
  const links = ["Lab racks.racks.json", "Lab plan.ipplan.json", "Lab cables.cablemap.json"].map((item) => ({ path: item }));
  await app.api("PUT", "/api/sites/file", { path: "Lab.site.json", document: { kind: "nerdgram.site", version: 1, name: "Lab", links } });
  const plan = await app.read("Lab plan.ipplan.json");

  await page.goto("/tools/sites/edit/Lab.site.json");
  const notice = page.getByRole("status").filter({ hasText: "3 documents here are not linked" });
  await notice.getByRole("button", { name: "Review links" }).click();
  const review = dialog(page, "Review links");
  await expect(review).toContainText("1 of 1 rack matches");
  await review.getByRole("checkbox", { name: /^Link to Lab racks Rack elevation · 1 of 1/ }).uncheck();
  expect(await app.read("Lab plan.ipplan.json")).toBe(plan);
  await review.getByRole("button", { name: "Link documents" }).click();
  const done = dialog(page, "Made 1 link");
  await expect(done).toContainText("Lab plan to Lab racks");
  await expect(done).toContainText("Lab racks: 1 problem");
  expect(await app.read("Lab plan.ipplan.json")).toContain("Lab racks.racks.json");
  expect(await app.read("Lab cables.cablemap.json")).not.toContain("Lab racks.racks.json");
  await done.locator(".btn", { hasText: "Close" }).click();

  // The link left unchecked does not ask again, and stays within reach.
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review links" })).toBeVisible();
  await page.goto("/tools/racks/edit/Lab%20racks.racks.json");
  await page.getByRole("tab", { name: "Devices" }).click();
  await expect(page.getByText("is in no subnet of IP plan Lab plan").first()).toBeVisible();
});

test("T11 a change is run step by step, with its times, and a failed step offers rollback", async ({ page, app }) => {
  const step = (id: string, phase: string, task: string) => ({ id, phase, task, status: "Not started", duration: "5" });
  const document = {
    kind: "nerdgram.runbook",
    version: 1,
    name: "Swap core",
    fields: { changeNumber: "CHG0001", timeZone: "UTC", rollbackTrigger: "No uplink after 10 minutes" },
    steps: [step("a", "Pre-check", "Save the running config"), step("b", "Implementation", "Move the uplink"), step("r", "Rollback", "Move the uplink back")],
  };
  await app.api("PUT", "/api/runbooks/file", { path: "Swap core.runbook.json", document });
  type Saved = { fields: Record<string, string>; steps: Record<string, string>[] };
  const file = async () => JSON.parse(await app.read("Swap core.runbook.json")) as Saved;
  const time = /^\d{4}-\d\d-\d\d \d\d:\d\d$/;

  await page.goto("/tools/runbooks/edit/Swap%20core.runbook.json?view=run");
  await expect(page.getByText(/^Times are in UTC/)).toBeVisible();
  await page.getByRole("button", { name: "Start change" }).click();
  await page.getByRole("button", { name: "Start step" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Implementation 1" })).toBeFocused();
  await page.getByRole("button", { name: "Start step" }).click();
  await expect.poll(async () => (await file()).steps[1]?.status).toBe("In progress");
  const midway = await file();
  expect(midway.fields).toMatchObject({ state: "Implement", actualStart: expect.stringMatching(time) });
  expect(midway.steps[0]).toMatchObject({ status: "Done", started: expect.stringMatching(time), finished: expect.stringMatching(time) });

  // The page hears about a save just after the file changes. Leave once it says so.
  await saved(page, app, "Swap core.runbook.json");
  // Opened again with no tab named, it carries on in the middle of the step.
  await page.goto("/tools/runbooks/edit/Swap%20core.runbook.json");
  await expect(page.getByRole("heading", { name: "Implementation 1" })).toBeVisible();
  await page.getByRole("button", { name: "Failed", exact: true }).click();
  const failed = page.getByRole("group", { name: "This step failed" });
  await expect(failed).toContainText("No uplink after 10 minutes");
  await failed.getByRole("button", { name: "Go to rollback" }).click();
  await page.getByRole("button", { name: "Start step" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Finish change" }).click();
  const finish = dialog(page, "Finish change");
  await expect(finish.getByLabel("Outcome")).toHaveValue("Rolled back");
  await finish.getByLabel("Close notes").fill("The uplink stayed down.");
  await finish.getByRole("button", { name: "Finish change" }).click();
  await expect.poll(async () => (await file()).fields.state).toBe("Review");
  const done = await file();
  expect(done.fields).toMatchObject({ outcome: "Rolled back", closeNotes: "The uplink stayed down.", actualEnd: expect.stringMatching(time) });
  expect(done.steps.map((item) => item.status)).toEqual(["Done", "Failed", "Done"]);

  await saved(page, app, "Swap core.runbook.json");
  await expect(page.getByRole("link", { name: "Docs", exact: true })).toHaveAttribute("href", "/docs/docs/features.md#run-a-change");
  await page.goto("/docs/docs/features.md#run-a-change");
  await expect(page.getByRole("heading", { name: "Run a change" })).toBeInViewport();
});

test("T12 Impact view takes several things as one outage and drafts a change runbook", async ({ page, app }) => {
  const device = (id: string, name: string, psu1Pdu: string, psu2Pdu: string) => ({ id, rack: "R1", name, role: "Server", psu1Pdu, psu2Pdu });
  await app.api("PUT", "/api/racks/file", {
    path: "Hall.racks.json",
    document: {
      kind: "nerdgram.racks", version: 1, name: "Hall", fields: { site: "Lab" }, racks: [{ id: "r1", name: "R1" }],
      devices: [device("d1", "lab-dual", "PDU-A", "PDU-B")],
      pdus: [{ id: "p1", rack: "R1", name: "PDU-A" }, { id: "p2", rack: "R1", name: "PDU-B" }],
    },
  });
  const main = page.getByRole("main");
  await page.goto("/impact");
  await page.getByRole("searchbox").fill("PDU-A");
  await main.getByRole("link", { name: /PDU-A/ }).click();
  await expect(main).toContainText("Stays up");
  await main.getByRole("button", { name: "Add another" }).click();
  await page.getByRole("searchbox", { name: /^Add a device/ }).fill("PDU-B");
  await main.getByRole("link", { name: /PDU-B/ }).click();
  await expect(main.getByRole("heading", { name: "2 items, as one outage" })).toBeVisible();
  await expect(main).toContainText("Loses power");
  // Back, forward, and a reload keep the selection. Cancel comes back to it.
  await page.goBack();
  await expect(main).toContainText("Stays up");
  await page.goForward();
  await page.reload();
  await expect(main.getByRole("button", { name: "Remove PDU PDU-B" })).toBeVisible();
  await main.getByRole("button", { name: "Create runbook" }).click();
  await dialog(page, "New change runbook").getByRole("button", { name: "Cancel" }).click();
  await expect(main.getByRole("button", { name: "Remove PDU PDU-B" })).toBeVisible();
  await expect(app.read("Change to PDU-A and 1 more.runbook.json")).rejects.toThrow();
  await main.getByRole("button", { name: "Create runbook" }).click();
  await expect(page.getByText("It starts from Impact view for PDU-A and 1 more, with 2 steps.")).toBeVisible();
  await dialog(page, "New change runbook").getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/tools\/runbooks\/edit/);
  const saved = JSON.parse(await app.read("Change to PDU-A and 1 more.runbook.json")) as { fields: Record<string, string>; steps: { target: string; phase: string }[] };
  expect(saved.fields).toMatchObject({ configurationItems: "PDU-A, PDU-B, lab-dual", locations: "Lab · Rack R1", implementationPlan: "", plannedStart: "" });
  expect(saved.fields.riskAnalysis).toContain("Lose power:\n- lab-dual, rack R1");
  expect(saved.steps.map((step) => [step.phase, step.target])).toEqual([["Pre-check", "lab-dual"], ["Validation", "lab-dual"]]);
});

test("T13 a free port is found and reserved, and a device is placed in a gap that fits", async ({ page, app, context }) => {
  const port = (id: string, name: string, status: string) => ({ id, rack: "R1", device: "lab-sw", name, status, type: "RJ45", speed: "1G" });
  await app.api("PUT", "/api/racks/file", {
    path: "Hall.racks.json",
    document: {
      kind: "nerdgram.racks", version: 1, name: "Hall", fields: {}, racks: [{ id: "r1", name: "R1", heightU: "10", powerBudget: "500" }],
      devices: [{ id: "d1", rack: "R1", name: "lab-sw", role: "Switch", position: "3", heightU: "1", powerTypical: "100" }],
      ports: [port("p1", "Gi1/0/1", "Free"), port("p2", "Gi1/0/2", "Free"), port("p3", "Gi1/0/3", "Reserved")],
    },
  });
  await app.api("PUT", "/api/cablemaps/file", {
    path: "Campus.cablemap.json",
    document: {
      kind: "nerdgram.cablemap", version: 1, name: "Campus",
      runs: [{ id: "c1", label: "C-1", source: { rack: "R1", panel: "lab-sw", port: "GigabitEthernet1/0/1" }, destination: { rack: "R9", panel: "PP-9", port: "1" } }],
    },
  });
  type Hall = { devices: Record<string, string>[]; ports: Record<string, string>[] };
  const hall = async () => JSON.parse(await app.read("Hall.racks.json")) as Hall;
  await page.goto("/tools/racks/edit/Hall.racks.json");
  await page.getByRole("tab", { name: "Ports" }).click();
  await expect(page.getByText("lab-sw Gi1/0/1 is marked Free, but Cable C-1 in Campus is on it.")).toBeVisible();
  await page.getByRole("button", { name: "Find a free port" }).click();
  const ports = dialog(page, "Find a free port");
  await expect(ports.getByRole("status")).toHaveText("1 free port");
  await expect(ports.getByRole("heading", { name: "Check these" })).toBeVisible();
  // The section ships with the app.
  const [guide] = await Promise.all([context.waitForEvent("page"), ports.getByRole("link", { name: "How ports are found" }).click()]);
  await expect(guide.getByRole("heading", { name: "Find a free port" })).toBeInViewport();
  await guide.close();
  await ports.getByRole("checkbox", { name: /Gi1\/0\/2/ }).check();
  await ports.getByLabel("Description for the reserved ports").fill("Camera uplink");
  await ports.getByRole("button", { name: "Reserve 1 port" }).click();
  await expect.poll(async () => (await hall()).ports.map((item) => `${item.status} ${item.description ?? ""}`.trim())).toEqual(["Free", "Reserved Camera uplink", "Reserved"]);

  await page.getByRole("tab", { name: "Elevation" }).click();
  await page.getByRole("button", { name: "Find rack space" }).click();
  const space = dialog(page, "Find rack space");
  await space.getByLabel("Height (U)").fill("2");
  await space.getByLabel("Power (W)").fill("150");
  await expect(space.getByRole("status")).toHaveText("2 gaps fit");
  await space.getByRole("radio", { name: /U4 to U10/ }).check();
  await expect(space.getByText("Power budget: 250 W left").first()).toBeVisible();
  await space.getByRole("button", { name: "Show in elevation" }).click();
  await expect(page.locator("[data-gap]")).toBeVisible();
  await page.getByRole("button", { name: "Find rack space" }).click();
  await space.getByLabel("Height (U)").fill("2");
  await space.getByLabel("Power (W)").fill("150");
  await space.getByRole("button", { name: "Add device here" }).click();
  await expect(page.getByText("Added a Planned device in R1 at U1.")).toBeVisible();
  await expect.poll(async () => (await hall()).devices[1]).toMatchObject({ rack: "R1", position: "1", heightU: "2", status: "Planned", powerTypical: "150" });
});

test("T14 an edit made just as a save finishes stays in the editor", async ({ page, app }) => {
  const tasks = ["Save the config", "Move the uplink", "Move the servers", "Check the routes", "Close the ticket"];
  await app.api("PUT", "/api/runbooks/file", {
    path: "Swap core.runbook.json",
    document: {
      kind: "nerdgram.runbook", version: 1, name: "Swap core", fields: { timeZone: "UTC" },
      steps: tasks.map((task, index) => ({ id: `s${index}`, phase: "Implementation", task, status: "Not started" })),
    },
  });
  await page.goto("/tools/runbooks/edit/Swap%20core.runbook.json?view=run");
  await expect(page.getByRole("button", { name: "Start change" })).toBeEnabled();
  // Press the next button the moment each save finishes, sooner than a person or Playwright can.
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.body.dataset.unsaved) return;
      document.querySelector<HTMLButtonElement>(".runbook-run-step .runbook-run-actions .btn-primary")?.click();
    }).observe(document.body, { attributes: true, attributeFilter: ["data-unsaved"] });
  });
  await page.getByRole("button", { name: "Start change" }).click();
  await expect(page.getByText(`${tasks.length} of ${tasks.length}`)).toBeVisible();
  await saved(page, app, "Swap core.runbook.json");
  const file = JSON.parse(await app.read("Swap core.runbook.json")) as { steps: { status: string }[] };
  expect(file.steps.map((step) => step.status)).toEqual(tasks.map(() => "Done"));
  await expect(page).toHaveURL(/Swap%20core\.runbook\.json/);
});

test("T15 the ports recorded on a device are drawn in the elevation by status", async ({ page, app }) => {
  const port = (id: string, device: string, name: string, status: string) => ({ id, rack: "R1", device, name, status });
  await app.api("PUT", "/api/racks/file", {
    path: "Hall.racks.json",
    document: {
      kind: "nerdgram.racks", version: 1, name: "Hall", fields: {}, racks: [{ id: "r1", name: "R1", heightU: "10" }],
      devices: [
        { id: "d1", rack: "R1", name: "lab-fw", role: "Firewall", position: "3", heightU: "1" },
        { id: "d2", rack: "R1", name: "lab-sw", role: "Switch", position: "5", heightU: "1" },
      ],
      ports: [port("p1", "lab-fw", "eth1", "Active"), port("p2", "lab-fw", "eth2", "Free"), port("p3", "lab-fw", "eth3", "Failed")],
    },
  });
  await page.goto("/tools/racks/edit/Hall.racks.json");
  const picture = page.getByRole("img", { name: "Hall rack elevation" });
  await expect(picture.locator('[data-device-id="d1"] [data-port]')).toHaveCount(3);
  await expect(picture.locator('[data-port="failed"] title')).toHaveText("eth3, Failed");
  await expect(picture.locator('[data-device-id="d2"] [data-ports="generic"]')).toBeVisible();
  await expect(picture).toContainText("None recorded");
  await page.getByRole("tab", { name: "Ports" }).click();
  await cell(page, "Status", "Reserved");
  await saved(page, app, "Hall.racks.json", "Reserved");
  await page.getByRole("tab", { name: "Elevation" }).click();
  await expect(picture.locator('[data-port="reserved"] title')).toHaveText("eth1, Reserved");
});
