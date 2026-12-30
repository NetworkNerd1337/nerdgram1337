import { dialog, drawing, expect, openEditor, saved, START_DIAGRAM, test, typeSource } from "./app.js";

const CHANGED = "flowchart LR\n  a[Changed box] --> b[Other box]\n";

test("E1 what you type is drawn, saved to disk, and still there after a reload", { tag: "@quick" }, async ({ page, app }) => {
  await openEditor(page);
  await typeSource(page, CHANGED);
  await expect(drawing(page)).toContainText("Changed box");
  await saved(page, app, "Start.mmd", CHANGED);
  await page.reload();
  await expect(drawing(page)).toContainText("Changed box");
});

test("E2 a mistake in the code is listed as a problem, and the last good drawing stays", async ({ page }) => {
  await openEditor(page);
  await typeSource(page, "flowchart LR\n  a[Never closed --> b\n");
  const problems = page.getByRole("region", { name: "Problems" });
  await expect(problems).not.toContainText("No problems");
  await expect(drawing(page)).toContainText("Core switch");
  await typeSource(page, CHANGED);
  await expect(problems).toContainText("No problems");
  await expect(drawing(page)).toContainText("Changed box");
});

test("E3 a file changed by another program is not overwritten until you choose", async ({ page, app }) => {
  await openEditor(page);
  const outside = "flowchart LR\n  z[Edited elsewhere] --> y[Box]\n";
  await app.write("Start.mmd", outside);
  await typeSource(page, CHANGED);
  const box = dialog(page, "This diagram changed on disk");
  await expect(box).toContainText("Changed box");
  await expect(box).toContainText("Edited elsewhere");
  expect(await app.read("Start.mmd")).toBe(outside);
  await box.getByRole("button", { name: "Reload from disk" }).click();
  await expect(drawing(page)).toContainText("Edited elsewhere");
  expect(await app.read("Start.mmd")).toBe(outside);
});

test("E4 a second window opens the diagram read-only, and Who's editing lists it", async ({ page, context }) => {
  await openEditor(page);
  const second = await context.newPage();
  await openEditor(second);
  await expect(second.getByTestId("editor-lock-banner")).toBeVisible();
  await expect(second.getByRole("button", { name: "Take over editing" })).toBeVisible();
  await expect(second.getByRole("textbox", { name: "Mermaid source editor" })).not.toBeEditable();
  await second.goto("/editing");
  await expect(second.getByRole("main")).toContainText("Start");
  await expect(second.getByRole("main")).not.toContainText("Nothing is open.");
});

test("E5 the open file can be renamed from its header without losing an edit", async ({ page, app }) => {
  await openEditor(page);
  await typeSource(page, CHANGED);
  await page.getByRole("navigation", { name: "Folder path" }).getByRole("button", { name: "Start" }).click();
  const name = page.getByRole("banner").getByRole("textbox");
  await name.fill("Renamed");
  await name.press("Enter");
  await expect(page).toHaveURL(/\/edit\/Renamed\.mmd$/);
  await expect.poll(() => app.read("Renamed.mmd").catch(() => "")).toBe(CHANGED);
  await expect(app.read("Start.mmd")).rejects.toThrow(/ENOENT/);
});

test("E6 a named baseline can be restored after the diagram changes", async ({ page, app }) => {
  await openEditor(page);
  const history = dialog(page, "Version history");
  const openHistory = async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "History" }).click();
  };
  await openHistory();
  await history.getByRole("button", { name: "Save baseline" }).click();
  await history.getByLabel("Name", { exact: true }).fill("Before the change");
  await history.locator("form").getByRole("button", { name: "Save baseline" }).click();
  const baseline = history.getByRole("listitem").filter({ hasText: "Before the change" });
  await expect(baseline).toBeVisible();
  await history.getByRole("button", { name: "Close" }).click();
  await typeSource(page, CHANGED);
  await expect.poll(() => app.read("Start.mmd")).toBe(CHANGED);
  await openHistory();
  await baseline.getByRole("button", { name: "Restore" }).click();
  await expect.poll(() => app.read("Start.mmd")).toBe(START_DIAGRAM);
  await expect(drawing(page)).toContainText("Core switch");
});

test("E7 a theme picked in the toolbar is written to the file and redraws the diagram", async ({ page, app }) => {
  await openEditor(page);
  const before = await drawing(page).evaluate((svg) => svg.outerHTML);
  await page.getByRole("combobox", { name: "Theme" }).selectOption({ label: "Forest" });
  await expect.poll(() => app.read("Start.mmd")).toMatch(/theme: "?forest/);
  await expect.poll(() => drawing(page).evaluate((svg) => svg.outerHTML)).not.toBe(before);
});

test("E8 a linked node opens the other diagram", async ({ page, app }) => {
  await app.write("Overview.mmd", 'flowchart LR\n  a[Head office] --> b[Branch]\n  click a "Start.mmd"\n');
  await openEditor(page, "Overview.mmd");
  await drawing(page).getByText("Head office").click();
  await expect(page).toHaveURL(/\/edit\/Start\.mmd/);
  await expect(drawing(page)).toContainText("Core switch");
});

test("E9 Trace path lists each hop along the drawn links", { tag: "@quick" }, async ({ page, app }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Diagram tools" }).click();
  await page.getByRole("menuitem", { name: "Trace path" }).click();
  const panel = page.getByRole("group", { name: "Trace path" });
  await panel.getByRole("listbox", { name: "From nodes" }).getByRole("option", { name: /Core switch/ }).click();
  await panel.getByRole("listbox", { name: "To nodes" }).getByRole("option", { name: /Internet/ }).click();
  await panel.getByRole("button", { name: "Trace", exact: true }).click();
  await expect(panel.locator("ol li")).toHaveText([/Core switch/, /Edge router/, /Internet/]);
  await expect(drawing(page).locator(".is-traced").first()).toBeVisible();
  expect(await app.read("Start.mmd")).toBe(START_DIAGRAM);
});
