import { dialog, drawing, expect, itemAction, START_DIAGRAM, test } from "./app.js";

const card = (name: string) => ({ name: `Open ${name}`, exact: true });

test("L1 the dashboard lists a folder that was just made, and opens it", { tag: "@quick" }, async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", card("Start"))).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "New folder" }).click();
  const box = dialog(page, "New folder");
  await box.getByLabel("Folder name").fill("Branch sites");
  await box.getByRole("button", { name: "Create" }).click();
  await expect(box).toBeHidden();
  await page.locator(".sidebar").getByRole("button", { name: "Branch sites", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Branch sites");
});

test("L2 pasted Mermaid code becomes a diagram file and opens in the editor", { tag: "@quick" }, async ({ page, app }) => {
  await page.goto("/new");
  await page.getByLabel("File name").fill("Lab core");
  await page.getByLabel("Mermaid source").fill("flowchart LR\n  a[Lab router] --> b[Lab switch]\n");
  await page.getByRole("button", { name: "Start with pasted code" }).click();
  await expect(page).toHaveURL(/\/edit\/Lab%20core\.mmd$/);
  await expect(drawing(page)).toContainText("Lab router");
  expect(await app.read("Lab core.mmd")).toContain("a[Lab router] --> b[Lab switch]");
});

test("L3 a diagram can be renamed, duplicated, and moved to a folder from its menu", async ({ page, app }) => {
  await app.api("POST", "/api/folder", { path: "Sites" });
  await page.goto("/");
  await itemAction(page, "Start", "Rename");
  const rename = page.getByRole("dialog");
  await rename.getByRole("textbox").first().fill("Core");
  await rename.getByRole("button", { name: /Rename|Save/ }).click();
  await expect(page.getByRole("link", card("Core"))).toBeVisible();
  await itemAction(page, "Core", "Duplicate");
  await expect(page.getByRole("link", card("Core (copy)"))).toBeVisible();
  await itemAction(page, "Core", "Move to folder");
  const move = page.getByRole("dialog");
  await move.getByRole("treeitem", { name: /Sites/ }).click();
  await move.getByRole("button", { name: /^Move/ }).click();
  await expect(page.getByRole("link", card("Core"))).toBeHidden();
  expect(await app.read("Sites/Core.mmd")).toBe(START_DIAGRAM);
  expect(await app.read("Core (copy).mmd")).toBe(START_DIAGRAM);
});

test("L4 a deleted diagram goes to Trash and can be restored", { tag: "@quick" }, async ({ page, app }) => {
  await page.goto("/");
  await itemAction(page, "Start", "Delete");
  await dialog(page, "Move to trash").getByRole("button", { name: "Move to trash" }).click();
  await expect(page.getByRole("link", card("Start"))).toBeHidden();
  await expect(app.read("Start.mmd")).rejects.toThrow(/ENOENT/);
  await page.getByRole("button", { name: "Trash (1)" }).click();
  await page.getByRole("button", { name: "Restore Start" }).click();
  await expect(page.getByRole("button", { name: "Trash", exact: true })).toBeVisible();
  expect(await app.read("Start.mmd")).toBe(START_DIAGRAM);
});

test("L5 Undo brings back what was just deleted", async ({ page, app }) => {
  await page.goto("/");
  await itemAction(page, "Start", "Delete");
  await dialog(page, "Move to trash").getByRole("button", { name: "Move to trash" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("link", card("Start"))).toBeVisible();
  expect(await app.read("Start.mmd")).toBe(START_DIAGRAM);
});

test("L6 search finds a diagram by the text inside it", async ({ page, app }) => {
  await app.write("Backbone.mmd", "flowchart LR\n  a[lab-rtr-77] --> b[Peer]\n");
  await page.goto("/");
  await page.getByLabel("Search", { exact: true }).fill("lab-rtr-77");
  await expect(page.getByRole("main").getByRole("link", { name: /Backbone/ }).first()).toBeVisible();
  await expect(page.getByRole("link", card("Start"))).toBeHidden();
});

test("L7 an imported file never replaces one with the same name unless you choose it", async ({ page, app }) => {
  await page.goto("/");
  const chosen = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await (await chosen).setFiles({ name: "Start.mmd", mimeType: "text/plain", buffer: Buffer.from("flowchart LR\n  x[Imported] --> y[Box]\n") });
  const box = dialog(page, "Import diagrams");
  await box.getByLabel("What to do with Start.mmd").selectOption("rename");
  await box.getByRole("button", { name: /^Import/ }).click();
  await expect(box).toBeHidden();
  await expect(page.getByRole("heading", { name: "Diagrams (2)" })).toBeVisible();
  expect(await app.read("Start.mmd")).toBe(START_DIAGRAM);
});

test("L8 a bookmarked diagram is in Bookmarks, and an opened one is in Recent", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("article").filter({ hasText: "Start" }).getByRole("button", { name: "Bookmark" }).click();
  await page.getByRole("button", { name: /^Bookmarks \( ?1 ?\)/ }).click();
  await expect(dialog(page, "Bookmarks")).toContainText("Start");
  await page.keyboard.press("Escape");
  await page.getByRole("link", card("Start")).click();
  await expect(drawing(page)).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: /^Recent \( ?1 ?\)/ }).click();
  await dialog(page, "Recent").getByRole("button", { name: "Start (Start.mmd)" }).click();
  await expect(page).toHaveURL(/\/edit\/Start\.mmd$/);
});

test("L9 a diagram dragged onto a folder moves there", async ({ page, app }) => {
  await app.api("POST", "/api/folder", { path: "Sites" });
  await page.goto("/");
  await page.getByRole("article").filter({ hasText: "Start" }).dragTo(page.locator(".sidebar").getByRole("button", { name: "Sites", exact: true }));
  await expect.poll(() => app.read("Sites/Start.mmd").catch(() => "")).toBe(START_DIAGRAM);
});

test("L10 several selected items move to Trash together", async ({ page, app }) => {
  await app.write("Second.mmd", START_DIAGRAM);
  await page.goto("/");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select diagram Start" }).check();
  await page.getByRole("checkbox", { name: "Select diagram Second" }).check();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /trash/i }).click();
  await expect(page.getByRole("button", { name: "Trash (2)" })).toBeVisible();
});

test("L11 a template becomes a new diagram in the library", async ({ page, app }) => {
  await page.goto("/templates");
  await page.getByLabel("Search templates").fill("Spine");
  await page.getByRole("article").filter({ hasText: /spine/i }).first().getByRole("button", { name: "Use template" }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("File name").fill("Lab fabric");
  await box.getByRole("button", { name: /^Create/ }).click();
  await expect(page).toHaveURL(/\/edit\/Lab%20fabric\.mmd$/);
  await expect(drawing(page)).toBeVisible();
  expect(await app.read("Lab fabric.mmd")).toMatch(/spine/i);
});
