import { drawing, expect, networkAddress, test } from "./app.js";
import type { Locator } from "@playwright/test";

/** Every page of the app, and a heading or name it must show. */
const PAGES: [string, string | RegExp][] = [
  ["/", "Dashboard"],
  ["/new", "What do you want to diagram?"],
  ["/generate", "Generate a diagram from data"],
  ["/templates", "Template gallery"],
  ["/settings", "Settings"],
  ["/impact", "Impact view"],
  ["/health", "Diagram health"],
  ["/editing", "Who's editing"],
  ["/storage", "Storage"],
  ["/reference", "Syntax Reference Library"],
  ["/docs/docs/README.md", "Docs"],
  ["/tools/cables", "Cable map"],
  ["/tools/circuits", "Circuit inventory"],
  ["/tools/runbooks", "Change runbook"],
  ["/tools/racks", "Rack elevation"],
  ["/tools/ipplans", "IP and VLAN plan"],
  ["/tools/sites", "Site package"],
  ["/tools/config", "Config explorer"],
];

test("P1 every page opens without an error", { tag: "@quick" }, async ({ page }) => {
  for (const [path, title] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title }).first(), path).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
});

test("P2 every page fits a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, title] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title }).first(), path).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} is wider than the screen`).toBeLessThanOrEqual(390);
  }
});

test("P3 the sidebar opens each tool", async ({ page }) => {
  await page.goto("/");
  const tools = page.getByRole("region", { name: "Tools" });
  for (const name of ["Cable map", "Circuit inventory", "Change runbook", "Rack elevation", "IP and VLAN plan", "Site package", "Config explorer", "Impact view", "Diagram health", "Who's editing"]) {
    await tools.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^${name}`));
  }
});

test("P4 a dark appearance applies at once and is kept after a reload", async ({ page }) => {
  await page.goto("/settings");
  const textColor = () => page.evaluate(() => getComputedStyle(document.querySelector(".sidebar")!).color);
  await page.getByRole("radio", { name: /^Light\./ }).check();
  const light = await textColor();
  await page.getByRole("radio", { name: /^Dark\./ }).check();
  await expect.poll(textColor).not.toBe(light);
  const dark = await textColor();
  await page.reload();
  await expect(page.getByRole("radio", { name: /^Dark\./ })).toBeChecked();
  expect(await textColor()).toBe(dark);
});

test("P5 the Commands window finds a diagram and opens it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Open Start", exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  const commands = page.getByRole("dialog", { name: "Commands" });
  await commands.getByRole("combobox", { name: "Search commands" }).fill("Start");
  await commands.getByRole("option", { name: /Open.*Start/ }).first().click();
  await expect(page).toHaveURL(/\/edit\/Start\.mmd$/);
  await expect(drawing(page)).toBeVisible();
});

test("P6 the Docs button on every page opens a guide that exists", async ({ page, context }) => {
  for (const [path, title] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title }).first(), path).toBeVisible();
    const href = await page.getByRole("link", { name: "Docs", exact: true }).getAttribute("href");
    const guide = await context.newPage();
    await guide.goto(href!);
    await expect(guide.getByRole("main").getByRole("heading").first(), `the guide of ${path}`).toBeVisible();
    const anchor = new URL(guide.url()).hash.slice(1);
    if (anchor) await expect(guide.locator(`[id="${anchor}"]`), `the section of ${path}`).toBeVisible();
    await guide.close();
  }
});

test("P7 the syntax reference shows a topic with no internet connection", async ({ page }) => {
  await page.goto("/reference");
  await page.getByRole("button", { name: "Sequence Diagram" }).click();
  await expect(page.getByRole("article")).toContainText("sequenceDiagram");
});

test("P8 Expand all opens every settings card", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(page.getByRole("main").locator(".settings-card-toggle[aria-expanded=false]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create token" })).toBeVisible();
});

test("P16 Settings has four groups, and the links along the top open a card in each of them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings");
  const cards = [
    ["Look and feel", "Date and time format"],
    ["Files and sync", "Diagram folder"],
    ["Network and security", "Servers NerdGram trusts"],
    ["This app", "Instance name"],
  ] as const;
  const bar = page.getByRole("navigation", { name: "Settings sections" });
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(cards.map(([group]) => group));
  for (const [group] of cards) {
    const titles = await main.getByRole("region", { name: group }).locator(".settings-card-title").allTextContents();
    const links = await bar.getByRole("group", { name: group }).getByRole("link").evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
    expect(links, group).toEqual(titles);
  }
  for (const [group, card] of cards) {
    const toggle = page.getByRole("region", { name: group }).getByRole("heading", { level: 3 }).getByRole("button", { name: card });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await bar.getByRole("group", { name: group }).getByRole("link", { name: card }).click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeInViewport();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("P17 the HTTPS card asks how to set it up and shows the steps of one choice at a time, with the restart help closed below, and it fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings#https");
  const card = page.locator("#https");
  const choices = card.getByRole("group", { name: "How do you want to set up HTTPS?" });
  await expect(choices.getByRole("radio")).toHaveCount(4);
  const steps = [
    ["Quick setup", "Make and turn on"],
    ["No browser warnings", "Open the guide"],
    ["I already have a certificate", "Check and turn on"],
    ["Have an authority sign one", "Create signing request"],
  ] as const;
  for (const [choice, action] of steps) {
    await choices.getByRole("radio", { name: choice }).check();
    await expect(card.locator(".https-choice-body")).toHaveCount(1);
    await expect(choices.getByRole("group", { name: choice }).getByRole("button", { name: action })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), choice).toBeLessThanOrEqual(0);
  }
  const restart = card.getByText("Do I need to restart NerdGram?");
  expect((await restart.boundingBox())!.y).toBeGreaterThan((await choices.getByText("Have an authority sign one").boundingBox())!.y);
  await expect(card.getByText("npm restart")).toBeHidden();
  await choices.getByRole("radio", { name: "No browser warnings" }).check();
  await choices.getByRole("button", { name: "Open the guide" }).click();
  const guide = page.getByRole("dialog", { name: "Make your own CA and certificate" });
  await expect(guide.getByRole("tab", { name: "macOS" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  await expect(choices.getByRole("button", { name: "Open the guide" })).toBeFocused();
});

test("P19 Settings opened from a link to a card lets you move on to another card, and the same link still works again", async ({ page }) => {
  await page.goto("/settings#https");
  const active = page.locator(".settings-card.is-active");
  await expect(active).toHaveAttribute("id", "https");
  const bar = page.getByRole("navigation", { name: "Settings sections" });
  const cards = [
    ["instance", () => page.locator("#instance .settings-card-toggle").click()],
    ["bookmarks", () => bar.getByRole("link", { name: "Bookmarks" }).click()],
    ["trusted-servers", () => page.locator("#trusted-servers .settings-card-toggle").click()],
  ] as const;
  for (const [id, select] of cards) {
    await select();
    // The page asks for the Git sync status every two seconds, and draws again with each answer.
    for (let answer = 0; answer < 2; answer += 1) await page.waitForResponse((response) => response.url().endsWith("/api/sync/status"));
    await expect(active).toHaveAttribute("id", id);
  }
  await page.locator("#trusted-servers").getByRole("link", { name: "HTTPS for NerdGram" }).click();
  await expect(active).toHaveAttribute("id", "https");
});

test("P9 an unfinished Git sync setup is named in the sidebar, and its link opens the card that finishes it", async ({ page, app }) => {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Tools" })).toBeVisible();
  const notice = page.getByRole("region", { name: "Git sync" });
  await expect(notice).toHaveCount(0);
  // What a finished sign-in leaves behind. The token is made up, and nothing here contacts GitHub.
  await app.write(".meta/github-token", "made-up-token");
  await page.reload();
  await expect(notice).toContainText("Setup is not finished");
  await notice.getByRole("link", { name: "Choose a repository" }).click();
  const card = page.getByRole("region", { name: "Choose the repository" });
  await expect(card).toBeFocused();
  await expect(card).toBeInViewport();
  await expect(card.getByLabel("Repository name")).toBeVisible();
  // Undoing the sign-in is the other way out.
  await card.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(card).toHaveCount(0);
  await expect(notice).toHaveCount(0);
});

test("P10 the card where a repository is chosen has a guide for sharing one, and it fits a phone", async ({ page, app }) => {
  // What a finished sign-in leaves behind. The token is made up, and nothing here contacts GitHub.
  await app.write(".meta/github-token", "made-up-token");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings#sync-finish");
  const card = page.getByRole("region", { name: "Choose the repository" });
  const help = card.getByRole("button", { name: "How to share" });
  await help.click();
  const guide = page.getByRole("dialog", { name: "Share a repository" });
  await expect(guide.getByRole("heading", { name: "Invite the teammate on GitHub" })).toBeVisible();
  await expect(guide.getByRole("heading", { name: "Connect with the owner in the name" })).toBeVisible();
  expect(await guide.locator(".modal-scroll").evaluate((body) => body.scrollWidth - body.clientWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  await expect(help).toBeFocused();
  await card.getByLabel("Repository name").fill("casey/network");
  await expect(card.getByRole("button", { name: "Use repository and sync" })).toBeVisible();
});

test.describe("a container published on 127.0.0.1", () => {
  test.use({ container: { NERDGRAM_LOOPBACK_PUBLISH: "1" } });

  test("P11 Git sync sign-in works in the browser for a container published on 127.0.0.1", async ({ page, app }) => {
    await page.goto("/settings#github-sync");
    await expect(page.getByRole("button", { name: "Connect to GitHub" })).toBeVisible();
    await expect(page.getByTestId("docker-sync-note")).toHaveCount(0);
    // The Client ID is made up, and saving it does not contact GitHub.
    await app.api("POST", "/api/sync/client-id", { clientId: "Iv1.madeupid" });
    await app.write(".meta/github-token", "made-up-token");
    await page.reload();
    await expect(page.getByRole("region", { name: "Choose the repository" }).getByRole("button", { name: "Disconnect" })).toBeVisible();
  });
});

test.describe("a container that does not say how it is published", () => {
  test.use({ container: {} });

  test("P12 without that setting, Settings says how to allow Git sync sign-in, and it fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/settings#github-sync");
    const note = page.getByTestId("docker-sync-note");
    await expect(note).toContainText("NERDGRAM_LOOPBACK_PUBLISH");
    await expect(page.getByRole("button", { name: "Connect to GitHub" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("NerdGram on a network address, without Docker", () => {
  // The same start as a container, bound to this machine's network address, but not one.
  test.use({ container: { NERDGRAM_INSTALL: "git" } });

  test("P13 Git sync on a network address highlights the sidebar card, and its link opens the notice in Settings, which fits a phone", async ({ page, app }) => {
    await page.goto("/");
    const card = page.getByRole("region", { name: "Git sync" });
    await expect(page.getByRole("region", { name: "Tools" })).toBeVisible();
    await expect(card).toHaveCount(0);
    // A connection written after the start, so nothing here contacts GitHub.
    await app.write(".meta/github-sync.json", JSON.stringify({ version: 1, enabled: true, login: "casey", owner: "casey", repo: "network", private: true, documents: true }));
    await page.reload();
    await expect(card).toContainText("Open to a network");
    await card.getByRole("link", { name: "See what this allows" }).click();
    const notice = page.getByRole("group", { name: "NerdGram is open to a network, and Git sync is on" });
    await expect(notice).toBeFocused();
    await expect(notice.getByRole("heading").first()).toBeInViewport();
    await expect(notice).toContainText("HOST");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Dismissing hides the highlight in the sidebar. The notice in Settings stays.
    await page.goto("/");
    await card.getByRole("button", { name: "Dismiss until the address changes" }).click();
    await expect(card).not.toContainText("Open to a network");
    await page.reload();
    await expect(card.getByRole("button", { name: "Pull now" })).toBeVisible();
    await expect(card).not.toContainText("Open to a network");
    await page.goto("/settings#github-sync");
    await expect(notice).toBeVisible();
  });
});

test.describe("with a saved port", () => {
  test.use({ savedPort: true });

  test("P14 NerdGram starts on the port saved in Settings, and saving another one links to the new address", async ({ page, app }) => {
    const port = Number(new URL(app.url).port);
    await page.goto("/settings#host");
    const card = page.locator("#host");
    await expect(card.getByLabel("Port", { exact: true })).toHaveValue(String(port));
    await expect(card).toContainText(`127.0.0.1:${port}`);
    const save = card.getByRole("button", { name: "Save address and port" });
    await card.getByLabel("Port", { exact: true }).fill("80");
    await expect(save).toBeDisabled();
    await card.getByLabel("Port", { exact: true }).fill(String(port + 100));
    await save.click();
    const next = card.getByRole("link", { name: `http://127.0.0.1:${port + 100}` });
    await expect(next).toHaveAttribute("href", `http://127.0.0.1:${port + 100}/settings#host`);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.reload();
    await expect(next).toBeVisible();
    await card.getByLabel("Port", { exact: true }).fill(String(port));
    await save.click();
    await expect(next).toHaveCount(0);
  });
});

test.describe("in a Docker Compose container", () => {
  test.use({ container: { NERDGRAM_INSTALL_HINT: "compose" } });

  test("P15 in Docker, the address and port are information only, with the lines to change them, and they fit a phone", async ({ page, app }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/settings#host");
    const card = page.locator("#host");
    await expect(card).toContainText(new URL(app.url).host);
    await expect(card.getByRole("textbox")).toHaveCount(0);
    await expect(card.getByRole("button", { name: /Save/ })).toHaveCount(0);
    await expect(card.getByText("docker compose up -d").first()).toBeHidden();
    await card.getByText("Change the port", { exact: true }).click();
    await expect(card.getByText('PORT: "8790"')).toBeVisible();
    await card.getByText("Open it to your network", { exact: true }).click();
    await expect(card.getByText("NERDGRAM_LOOPBACK_PUBLISH").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("P18 in Docker, a browser that may not change HTTPS gets the same choices with the steps for the host", async ({ page }) => {
    await page.goto("/settings#https");
    const card = page.locator("#https");
    await card.getByRole("radio", { name: "Quick setup" }).check();
    await expect(card.getByText("nerdgram https make <lan-ip> --auto-renew")).toBeVisible();
    await expect(card.getByRole("button", { name: "Make and turn on" })).toHaveCount(0);
    for (const [choice, key] of [["No browser warnings", "server.key"], ["I already have a certificate", "server.key"], ["Have an authority sign one", "request.key"]] as const) {
      await card.getByRole("radio", { name: choice }).check();
      await expect(card.getByRole("group", { name: choice })).toContainText(`NERDGRAM_TLS_KEY=/certs/${key}`);
    }
    await card.getByRole("button", { name: "Open the guide" }).click();
    await expect(page.getByRole("dialog", { name: "Make a signing request" })).toContainText("request.csr");
  });
});

test.describe("HTTPS in a container published on 127.0.0.1", () => {
  // The certificate signs itself, so a person accepts the warning.
  test.use({ container: { NERDGRAM_LOOPBACK_PUBLISH: "1", NERDGRAM_INSTALL_HINT: "compose" }, ignoreHTTPSErrors: true });

  test("P22 in Docker, a certificate is made, renewed, and turned off in the browser, and it says how to move to a network address", async ({ page, app }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/settings#https");
    const card = page.locator("#https");
    await card.getByRole("radio", { name: "Quick setup" }).check();
    await card.getByLabel(/Names and addresses/).fill("198.51.100.7");
    await card.getByLabel("Key size").selectOption("2048");
    await card.getByRole("button", { name: "Make and turn on" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Turn on HTTPS" }).click();
    const secure = app.url.replace("http:", "https:");
    await page.waitForURL(`${secure}/**`);
    await expect(card.getByTestId("https-status")).toContainText("HTTPS only");
    await expect(card.getByTestId("https-address-next")).toContainText("198.51.100.7");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    await card.getByTestId("https-address-next").getByRole("link", { name: "Address and port" }).click();
    const address = page.locator("#host");
    await address.getByText("Open it to your network", { exact: true }).click();
    await expect(address.getByText("NERDGRAM_CORS_ORIGINS=https://<lan-ip>")).toBeVisible();

    const fingerprint = async () => ((await (await page.request.get(`${secure}/api/https`)).json()) as { certificate: { fingerprint: string } }).certificate.fingerprint;
    const first = await fingerprint();
    await card.getByRole("button", { name: "Renew certificate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Renew certificate" }).click();
    await expect.poll(fingerprint).not.toBe(first);
    await page.goto(`${secure}/settings#https`);
    await card.getByRole("button", { name: "Turn off HTTPS" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Turn off HTTPS" }).click();
    await page.waitForURL(`${app.url}/**`);
    await expect(card.getByTestId("https-status")).toContainText("Off");
  });
});

test.describe("HTTPS on this computer's network address, without Docker", () => {
  test.use({ container: { NERDGRAM_INSTALL: "git" }, ignoreHTTPSErrors: true });

  test("P23 on its own network address, the NerdGram computer can change HTTPS and trusted servers, and tokens stay closed", async ({ page, app }) => {
    const port = new URL(app.url).port;
    const address = networkAddress();
    const here = `${address}:${port}`;
    await page.goto(`http://${here}/settings#https`);
    const card = page.locator("#https");
    await card.getByRole("radio", { name: "Quick setup" }).check();
    await card.getByLabel("Key size").selectOption("2048");
    await expect(card.getByLabel(/Names and addresses/)).toHaveValue(address);
    await card.getByRole("button", { name: "Make and turn on" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Turn on HTTPS" }).click();
    await page.waitForURL(`https://${here}/**`);
    await expect(card.getByRole("button", { name: "Turn off HTTPS" })).toBeVisible();
    await expect(card.getByTestId("https-address-next")).toHaveCount(0);
    await page.goto(`https://${here}/settings#trusted-servers`);
    await expect(page.locator("#trusted-servers").getByRole("button", { name: "Add a certificate" })).toBeVisible();
    expect((await page.request.get(`https://${here}/api/tokens`)).status()).toBe(403);
  });
});

/** A made-up authority that signs nothing. It ends in 2126. */
const LAB_CA = `-----BEGIN CERTIFICATE-----
MIIBeTCCAR+gAwIBAgIUPZn2JeVCkGZcSi/uVpUj+vckYVwwCgYIKoZIzj0EAwIw
ETEPMA0GA1UEAwwGTGFiIENBMCAXDTI2MTIzMTEyMDQwNVoYDzIxMjYxMjA3MTIw
NDA1WjARMQ8wDQYDVQQDDAZMYWIgQ0EwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNC
AATZym9KlMdssXC+pDkbMWG9vUrDDroxkhe+4kEvznc8NDOmv7i5D+VZ26fU0ENh
isnRyemkzqHNC/NWwYJeaGMbo1MwUTAdBgNVHQ4EFgQUiDRPL+/puPXzsE0JZ83L
nnmj1cYwHwYDVR0jBBgwFoAUiDRPL+/puPXzsE0JZ83Lnnmj1cYwDwYDVR0TAQH/
BAUwAwEB/zAKBggqhkjOPQQDAgNIADBFAiEAl7+2eQ4a/jKSpShOhOkm71ojPMyJ
hoySwbSmfRQasnICIBSVDwJOcI74nsI/H3ZT8VOcOoMsqJii0IzbAMvVYHUO
-----END CERTIFICATE-----
`;

test.describe("trusted servers in a container published on 127.0.0.1", () => {
  test.use({ container: { NERDGRAM_LOOPBACK_PUBLISH: "1" } });

  test("P20 the trusted servers card adds and removes a certificate in the browser for a container published on 127.0.0.1", async ({ page }) => {
    await page.goto("/settings#trusted-servers");
    const card = page.locator("#trusted-servers");
    await expect(card.getByTestId("trusted-empty")).toContainText("you can remove them at any time");
    await expect(card.getByTestId("trusted-docker-steps")).toHaveCount(0);
    await card.getByLabel("Add a certificate").setInputFiles({ name: "lab-ca.pem", mimeType: "application/x-pem-file", buffer: Buffer.from(LAB_CA) });
    await page.getByRole("dialog", { name: "Trust this certificate?" }).getByRole("button", { name: "Trust" }).click();
    await expect(card.getByTestId("trusted-row")).toContainText("Lab CA");
    await page.reload();
    await card.getByRole("button", { name: "Remove Lab CA" }).click();
    await page.getByRole("dialog", { name: "Remove this certificate?" }).getByRole("button", { name: "Remove" }).click();
    await expect(card.getByRole("status")).toContainText("Lab CA is no longer trusted");
    await expect(card.getByTestId("trusted-row")).toHaveCount(0);
  });
});

test.describe("trusted servers in a container that does not say how it is published", () => {
  test.use({ container: {}, trustedCertificate: LAB_CA });

  test("P21 without that setting, the trusted servers card gives the commands to add and to remove each certificate, and it fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/settings#trusted-servers");
    const card = page.locator("#trusted-servers");
    await expect(card.getByTestId("trusted-docker-steps")).toContainText("NERDGRAM_LOOPBACK_PUBLISH");
    await expect(card.getByRole("button", { name: "Remove Lab CA" })).toHaveCount(0);
    await card.getByText("Remove Lab CA", { exact: true }).click();
    await expect(card.getByText(/nerdgram trust remove [0-9a-f]{64}$/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test("P24 the bar at the bottom of the sidebar opens Storage, which shows the disk and each document type, and it fits a phone", async ({ page, app }) => {
  await app.write("Edge.cablemap.json", JSON.stringify({ version: 1, name: "Edge", rows: [] }) + " ".repeat(9000));
  // The longest name with the longest share, for the phone below.
  await app.write("WAN.circuits.json", "{}");
  await page.goto("/");
  await page.getByRole("link", { name: /^Storage: library .* free/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Storage" })).toBeVisible();
  await expect(page.getByRole("region", { name: "The disk" })).toContainText(/free of .*B/);
  const library = page.getByRole("region", { name: "This library" });
  await expect(library.getByRole("row", { name: /^Diagrams 1 / })).toBeVisible();
  await expect(library.getByRole("row", { name: /^Cable maps 1 / })).toBeVisible();
  // Git sync is off, so its numbers are not there.
  await expect(page.getByRole("region", { name: "Git sync repository" })).toHaveCount(0);
  // Backups fills the row that it shares with Git sync otherwise.
  const width = async (region: Locator) => (await region.boundingBox())!.width;
  expect(await width(page.getByRole("region", { name: "Backups" }))).toBe(await width(library));
  await page.getByRole("region", { name: "Largest documents" }).getByRole("link", { name: "Start" }).click();
  await expect(drawing(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/storage");
  await expect(library).toBeVisible();
  const overflow = await library.getByRole("table").evaluateAll((tables) => tables.map((table) => table.getBoundingClientRect().width - table.parentElement!.clientWidth));
  expect(Math.max(...overflow)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("P25 Storage thins out old history after asking, and keeps the named version and the newest ones", async ({ page, app }) => {
  for (let n = 0; n < 8; n += 1) await app.api("PUT", "/api/file", { path: "Start.mmd", content: `graph TD\n  v${n}\n`, force: true });
  type History = { revisions: { id: string; name: string | null }[] };
  const history = () => app.api<History>("GET", "/api/history?path=Start.mmd");
  const oldest = (await history()).revisions.at(-1)!;
  await app.api("POST", "/api/history/baseline", { path: "Start.mmd", id: oldest.id, name: "Before the change" });
  await page.goto("/storage");
  const cleanUp = page.getByRole("region", { name: "Clean up" });
  await cleanUp.getByLabel("Keep the newest").selectOption("5");
  await cleanUp.getByRole("button", { name: "Thin out" }).click();
  await page.getByRole("dialog", { name: "Thin out version history" }).getByRole("button", { name: "Delete old versions" }).click();
  await expect(cleanUp.getByRole("status")).toHaveText("2 old versions deleted.");
  const left = (await history()).revisions;
  expect(left).toHaveLength(6);
  expect(left.at(-1)).toMatchObject({ id: oldest.id, name: "Before the change" });
});
