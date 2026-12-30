import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { drawing, expect, itemAction, openEditor, test } from "./app.js";

/** Choose a format in the editor's Export menu and read the file it downloads. */
async function exported(page: Page, format: string): Promise<{ name: string; bytes: Buffer }> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const started = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: format, exact: true }).click();
  const file = await started;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

test("O1 the SVG export holds the diagram's words", { tag: "@quick" }, async ({ page }) => {
  await openEditor(page);
  const svg = await exported(page, "SVG");
  expect(svg.name).toBe("Start.svg");
  expect(svg.bytes.toString("utf8")).toMatch(/<svg[\s\S]*Core switch[\s\S]*<\/svg>/);
});

test("O2 the PNG and PDF exports are real pictures and documents", async ({ page }) => {
  await openEditor(page);
  const png = await exported(page, "PNG");
  expect(png.name).toBe("Start.png");
  expect(png.bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(png.bytes.readUInt32BE(16), "width in pixels").toBeGreaterThan(300);
  const pdf = await exported(page, "PDF");
  expect(pdf.name).toBe("Start.pdf");
  expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
});

test("O3 a shared HTML file shows the diagram without NerdGram", async ({ page }) => {
  await page.goto("/");
  const started = page.waitForEvent("download");
  await itemAction(page, "Start", "Share");
  const file = await started;
  expect(file.suggestedFilename()).toBe("Start.html");
  await page.goto("about:blank");
  await page.setContent(await readFile(await file.path(), "utf8"));
  await expect(page.locator("svg").filter({ hasText: "Core switch" })).toBeVisible();
});

test("O4 Present shows the diagram on its own, and Exit returns to the editor", { tag: "@quick" }, async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Present", exact: true }).click();
  const show = page.getByRole("dialog", { name: "Presentation: Start" });
  await expect(show.locator("svg").first()).toContainText("Core switch");
  await page.mouse.move(600, 400);
  await show.getByRole("button", { name: "Exit presentation" }).click();
  await expect(show).toBeHidden();
  await expect(drawing(page)).toBeVisible();
});

test("O5 a linked node drills into its diagram while presenting", async ({ page, app }) => {
  await app.write("Overview.mmd", 'flowchart LR\n  a[Head office] --> b[Branch]\n  click a "Start.mmd"\n');
  await page.goto("/present/Overview.mmd");
  const show = page.getByRole("dialog", { name: /^Presentation/ });
  await show.getByText("Head office").click();
  await expect(show.locator("svg").first()).toContainText("Core switch");
});
