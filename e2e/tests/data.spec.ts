import { readFileSync } from "node:fs";
import { drawing, expect, openEditor, test } from "./app.js";

const LINKS = "Local Device,Local Port,Remote Device,Remote Port\nlab-core,Gi0/1,lab-edge,Gi0/2\n";
const sample = (file: string) => readFileSync(new URL(`../../docs/samples/${file}`, import.meta.url), "utf8");

test("D1 a pasted links table becomes a diagram", { tag: "@quick" }, async ({ page, app }) => {
  await page.goto("/generate");
  await page.getByLabel("Data", { exact: true }).fill(LINKS);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByText("2 nodes, 1 edge", { exact: true })).toBeVisible();
  await page.getByLabel("File name").fill("Lab links");
  await page.getByRole("button", { name: "Create diagram" }).click();
  await expect(page).toHaveURL(/\/edit\/Lab%20links\.mmd$/);
  await expect(drawing(page)).toContainText("lab-core");
  expect(await app.read("Lab links.mmd")).toContain("Gi0/1 – Gi0/2");
});

test("D2 Trace path walks the pasted routing tables", async ({ page, app }) => {
  await app.api("POST", "/api/generate", { path: "Routes.mmd", format: "route", text: sample("routes/cisco-ios-routes.route"), storeData: true });
  await openEditor(page, "Routes.mmd");
  await page.getByRole("button", { name: "Diagram tools" }).click();
  await page.getByRole("menuitem", { name: "Trace path" }).click();
  const panel = page.getByRole("group", { name: "Trace path" });
  await panel.getByRole("listbox", { name: "From nodes" }).getByRole("option").first().click();
  await panel.getByRole("listbox", { name: "To nodes" }).getByRole("option").nth(1).click();
  await panel.getByRole("button", { name: "Trace", exact: true }).click();
  await expect(panel).toContainText("Route-table walk.");
  await expect(panel.locator("ol li").first()).toBeVisible();
});

test("D3 another app, such as NerdPoll, sends a network with a token, and a second send updates the diagram", { tag: "@quick" }, async ({ page, app, request }) => {
  await page.goto("/settings#tokens");
  const card = page.locator("#tokens");
  await expect(card.getByLabel("Name")).toBeVisible();
  await card.getByLabel("Name").fill("Lab poller");
  await card.getByLabel("Scope").selectOption({ label: "Read and write" });
  await card.getByRole("button", { name: "Create token" }).click();
  await expect(page.getByText(/ng_[\w-]{20,}/)).toBeVisible();
  const token = /ng_[\w-]{20,}/.exec(await page.getByText(/ng_[\w-]{20,}/).innerText())![0];
  const send = (text: string) =>
    request.post("/api/v1/generate/upsert", { headers: { Authorization: `Bearer ${token}` }, data: { path: "Polled.mmd", format: "csv", text } });

  expect((await send(LINKS)).status()).toBe(201);
  await openEditor(page, "Polled.mmd");
  await expect(drawing(page)).toContainText("lab-edge");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Open Polled", exact: true })).toBeVisible();

  expect((await send(`${LINKS}lab-core,Gi0/3,lab-access,Gi0/1\n`)).status()).toBe(200);
  await openEditor(page, "Polled.mmd");
  await expect(drawing(page)).toContainText("lab-access");
  expect(await app.read("Polled.mmd")).toContain("lab-access");
});

test("D4 a token is shown once, a read token cannot write, and a revoked one stops working", async ({ page, request }) => {
  await page.goto("/settings#tokens");
  const card = page.locator("#tokens");
  await card.getByLabel("Name").fill("Lab reader");
  await card.getByRole("button", { name: "Create token" }).click();
  const shown = page.getByText(/ng_[\w-]{20,}/);
  await expect(shown).toBeVisible();
  const headers = { Authorization: `Bearer ${/ng_[\w-]{20,}/.exec(await shown.innerText())![0]}` };
  expect((await request.get("/api/v1/diagrams", { headers })).status()).toBe(200);
  expect((await request.post("/api/v1/generate/upsert", { headers, data: { path: "No.mmd", format: "csv", text: LINKS } })).status()).toBe(403);
  await page.reload();
  await expect(card).toContainText("Lab reader");
  await expect(shown).toBeHidden();
  await card.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Revoke/ }).click();
  await expect(card).toContainText(/revoked/i);
  await expect.poll(async () => (await request.get("/api/v1/diagrams", { headers })).status()).toBe(401);
});

test("D5 a pasted configuration is drawn as a map and is not saved", async ({ page }) => {
  await page.goto("/tools/config");
  await page
    .getByLabel("Configuration paste")
    .fill("hostname lab-r1\n!\ninterface GigabitEthernet0/1\n ip address 192.0.2.1 255.255.255.0\n!\nrouter ospf 1\n network 192.0.2.0 0.0.0.255 area 0\n");
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(page.getByRole("img", { name: "Configuration map" })).toContainText("lab-r1");
  await expect(page.getByRole("complementary", { name: "Configuration lines" })).toContainText("router ospf 1");
  await page.reload();
  await expect(page.getByLabel("Configuration paste")).toHaveValue("");
});

test("D6 Diagram health lists a broken diagram and opens it", async ({ page, app }) => {
  await app.write("Broken.mmd", "flowchart LR\n  a[Never closed --> b\n");
  await page.goto("/health");
  await expect(page.getByRole("region", { name: "Check summary" })).toContainText("2 checked");
  await page.getByRole("main").getByRole("link", { name: /Unclosed node label/ }).click();
  await expect(page).toHaveURL(/\/edit\/Broken\.mmd/);
  await expect(page.getByRole("region", { name: "Problems" })).not.toContainText("No problems");
});
