// A NerdGram of its own for each test: the built server on a loopback port,
// with an empty temporary data folder. Every value in the tests is made up, and
// addresses are from the documentation ranges.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base, expect, type Locator, type Page } from "@playwright/test";

export { expect };

const SERVER = fileURLToPath(new URL("../../server/dist/index.js", import.meta.url));
/** Worker 0 uses this port, worker 1 the next one, and so on. Not 8787, so a NerdGram you run is left alone. */
const FIRST_PORT = 8840;
const START_TIMEOUT_MS = 30_000;

export type App = {
  url: string;
  /** The text of a file in the data folder. */
  read: (file: string) => Promise<string>;
  /** Write a file in the data folder, as another program would. */
  write: (file: string, text: string) => Promise<void>;
  /** Call the app's own API, as its pages do. Fails the test unless the answer is a success. */
  api: <T = Record<string, unknown>>(method: string, route: string, body?: unknown) => Promise<T>;
};

/**
 * What a page did wrong while a test ran: a script error, a console error or
 * warning, a browser dialog in place of the app's own, a server error, or a
 * request to another host. A request the server refused on purpose (a 4xx) is
 * logged by the browser as "Failed to load resource" and is not a problem.
 */
function watch(page: Page, appUrl: string, problems: string[]): void {
  // This NerdGram also answers over HTTPS, and on this machine's network address when it listens there.
  const port = new URL(appUrl).port;
  const own = (url: URL) => url.port === port && [new URL(appUrl).hostname, findNetworkAddress()].includes(url.hostname);
  const where = () => {
    const url = page.url();
    return url.startsWith(appUrl) ? url.slice(appUrl.length) : url;
  };
  page.on("pageerror", (error) => problems.push(`script error on ${where()}: ${error.message}`));
  page.on("dialog", (dialog) => {
    // The app asks in its own dialogs. A beforeunload one means that the test left a page before it had saved.
    problems.push(`browser ${dialog.type()} dialog on ${where()}: ${dialog.message()}`);
    void dialog.accept().catch(() => undefined);
  });
  page.on("console", (message) => {
    if (message.type() !== "error" && message.type() !== "warning") return;
    if (/^Failed to load resource: the server responded with a status of 4\d\d/.test(message.text())) return;
    problems.push(`console.${message.type()} on ${where()}: ${message.text()}`);
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^(https?|wss?):/.test(url) && !own(new URL(url))) problems.push(`request to another host on ${where()}: ${url}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} from ${response.request().method()} ${response.url()}`);
  });
}

/**
 * What Docker does with a port published on 127.0.0.1: the browser connects to
 * loopback, and the server sees a network address. `connect` is that address.
 */
async function publish(port: number, connect: string): Promise<() => Promise<void>> {
  const open = new Set<net.Socket>();
  const forward = net.createServer((browser) => {
    const server = net.connect({ port, host: connect });
    for (const [from, to] of [[browser, server], [server, browser]] as const) {
      open.add(from);
      from.pipe(to);
      from.on("error", () => to.destroy());
      from.on("close", () => {
        open.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((done, fail) => forward.once("error", fail).listen(port, "127.0.0.1", done));
  return async () => {
    for (const socket of open) socket.destroy();
    await new Promise<void>((done) => forward.close(() => done()));
  };
}

function findNetworkAddress(): string | undefined {
  return Object.values(os.networkInterfaces()).flat().find((entry) => entry && !entry.internal && entry.family === "IPv4")?.address;
}

export function networkAddress(): string {
  const found = findNetworkAddress();
  if (!found) throw new Error("A container test needs a network address on this machine. It does not use the internet.");
  return found;
}

/** `container` starts it as a container published on 127.0.0.1, with these extra settings. `savedPort` starts it on a port saved in Settings, without HOST or PORT. `trusted` is a certificate added to the trusted servers earlier. */
async function startApp(port: number, container: Record<string, string> | null, savedPort: boolean, trusted: string | null): Promise<{ app: App; stop: () => Promise<void> }> {
  const home = await mkdtemp(path.join(os.tmpdir(), "nerdgram-e2e-"));
  const data = path.join(home, "data");
  await mkdir(path.join(data, ".meta"), { recursive: true });
  // A folder with a file in it is not seeded with the sample diagrams.
  await writeFile(path.join(data, "Start.mmd"), START_DIAGRAM);
  // Only what the server needs, so a NERDGRAM_ setting or a token in your shell is not used.
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: home,
    NODE_ENV: "production",
    HOST: container ? networkAddress() : "127.0.0.1",
    PORT: String(port),
    NERDGRAM_DATA_DIR: data,
    NERDGRAM_BACKUP_DIR: path.join(home, "backups"),
    NERDGRAM_INSTANCE_FILE: path.join(home, "instance.json"),
    NERDGRAM_UPDATE_CHECK: "off",
    ...(container ? { NERDGRAM_INSTALL: "docker", ...container } : {}),
  };
  if (savedPort) {
    delete env.HOST;
    delete env.PORT;
    await writeFile(path.join(home, "instance.json"), JSON.stringify({ listenPort: port }));
  }
  // Beside the instance file, where NerdGram keeps the list when that file is set.
  if (trusted) await writeFile(path.join(home, "trusted-servers.json"), JSON.stringify({ schemaVersion: 1, certificates: [trusted] }));
  const unpublish = env.HOST && container ? await publish(port, env.HOST) : async () => {};
  const child = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (chunk) => (log += String(chunk)));
  child.stderr.on("data", (chunk) => (log += String(chunk)));
  const exited = new Promise<void>((done) => child.once("exit", () => done()));
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
    await exited;
    await unpublish();
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  };

  const url = `http://127.0.0.1:${port}`;
  const end = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    const health = await fetch(`${url}/api/health`)
      .then((answer) => answer.json() as Promise<{ dataDir?: string }>)
      .catch(() => null);
    if (health?.dataDir === data) break;
    if (health || child.exitCode !== null || Date.now() > end) {
      await stop();
      throw new Error(`NerdGram did not start on port ${port}. Run "npm run build" first, and check that the port is free.\n${log}`);
    }
    await new Promise((done) => setTimeout(done, 50));
  }

  const app: App = {
    url,
    read: (file) => readFile(path.join(data, file), "utf8"),
    write: async (file, text) => {
      await mkdir(path.dirname(path.join(data, file)), { recursive: true });
      await writeFile(path.join(data, file), text);
    },
    api: async (method, route, body) => {
      const answer = await fetch(`${url}${route}`, {
        method,
        headers: { Origin: url, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await answer.text();
      expect(answer.ok, `${method} ${route}: ${answer.status} ${text}`).toBe(true);
      return JSON.parse(text || "{}");
    },
  };
  return { app, stop };
}

/** The one diagram every data folder starts with. */
export const START_DIAGRAM = `flowchart LR
  core[Core switch] --> edge[Edge router]
  edge --> isp[Internet]
`;

export const test = base.extend<{ app: App; watched: string[]; container: Record<string, string> | null; savedPort: boolean; trustedCertificate: string | null }>({
  /** Set with `test.use` to run NerdGram as a container published on 127.0.0.1. */
  container: [null, { option: true }],
  /** Set with `test.use` to start NerdGram on a port saved in Settings, as a person who set neither HOST nor PORT. */
  savedPort: [false, { option: true }],
  /** Set with `test.use` to start with this certificate, in PEM, already in the trusted servers. */
  trustedCertificate: [null, { option: true }],
  app: async ({ container, savedPort, trustedCertificate }, use, info) => {
    const { app, stop } = await startApp(FIRST_PORT + info.parallelIndex, container, savedPort, trustedCertificate);
    try {
      await use(app);
    } finally {
      await stop();
    }
  },
  baseURL: async ({ app }, use) => use(app.url),
  // Every page the test opens is watched, a second tab too.
  watched: [
    async ({ app, context }, use) => {
      const problems: string[] = [];
      context.on("page", (page) => watch(page, app.url, problems));
      await use(problems);
      expect(problems, "problems seen in the browser").toEqual([]);
    },
    { auto: true },
  ],
});

export const dialog = (page: Page, name: string | RegExp): Locator => page.getByRole("dialog", { name });

/** The item's menu on the dashboard, and one action in it. */
export async function itemAction(page: Page, item: string, action: string): Promise<void> {
  await page.getByRole("main").getByRole("button", { name: `More actions for ${item}`, exact: true }).click();
  await page.getByRole("menu", { name: `Actions for ${item}` }).getByRole("menuitem", { name: action, exact: true }).click();
}

/** The diagram drawn in the editor's preview, or in Present. */
export const drawing = (page: Page): Locator => page.locator("svg:has([data-ast])").filter({ visible: true });

/** Open a diagram in the editor and wait until it is drawn. */
export async function openEditor(page: Page, file = "Start.mmd"): Promise<void> {
  await page.goto(`/edit/${file}`);
  await expect(drawing(page)).toBeVisible();
}

/** Replace all the text in the code pane. */
export async function typeSource(page: Page, text: string): Promise<void> {
  // fill() sets the text in one step, so the editor adds no brackets or indents of its own.
  await page.getByRole("textbox", { name: "Mermaid source editor" }).fill(text);
}

/** Make a document from a tool's New page, and wait for its editor. */
export async function newDocument(page: Page, tool: string, name: string): Promise<void> {
  await page.goto(`/tools/${tool}/new`);
  const box = page.getByRole("dialog");
  await box.getByLabel("File name").fill(name);
  await box.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("navigation", { name: "Folder path" })).toContainText(name);
}

/**
 * Wait until the file holds everything that was typed, and the editor knows
 * that it does. The file is written a moment before the page hears back, and
 * leaving the page in between is leaving with unsaved work.
 */
export async function saved(page: Page, app: App, file: string, ...typed: string[]): Promise<void> {
  const missing = async () => {
    const text = await app.read(file).catch(() => "");
    return typed.filter((value) => !text.includes(value));
  };
  await expect.poll(missing, `not in ${file} yet`).toEqual([]);
  await expect(page.locator("body[data-unsaved]")).toHaveCount(0);
  await expect(page.getByText("Saved to disk")).toBeVisible();
}
