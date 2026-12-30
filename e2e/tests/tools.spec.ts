import type { Page } from "@playwright/test";
import { dialog, expect, newDocument, saved, test } from "./app.js";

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
