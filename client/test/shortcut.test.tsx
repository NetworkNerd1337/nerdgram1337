/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortcutHost } from "../src/components/ShortcutHost";
import { collectCommands, EMPTY_COMMAND_HOST } from "../src/lib/commands";
import {
  canUseShortcutFile,
  detectPlatform,
  normalizeAddress,
  openShortcutDialog,
  shortcutFile,
  shortcutSteps,
  watchInstallPrompt,
} from "../src/lib/shortcut";
import "../src/lib/shortcutCommands";

const UA = {
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  chromeWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  edgeWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
};

describe("shortcut platform", () => {
  it("reads the system and browser", () => {
    expect(detectPlatform(UA.safariMac)).toEqual({ system: "mac", browser: "safari" });
    expect(detectPlatform(UA.safariMac, 5)).toEqual({ system: "ios", browser: "safari" });
    expect(detectPlatform(UA.chromeWindows)).toEqual({ system: "windows", browser: "chrome" });
    expect(detectPlatform(UA.edgeWindows)).toEqual({ system: "windows", browser: "edge" });
    expect(detectPlatform(UA.firefoxLinux)).toEqual({ system: "other", browser: "firefox" });
    expect(detectPlatform(UA.chromeIphone)).toEqual({ system: "ios", browser: "chrome" });
    expect(detectPlatform(UA.chromeAndroid)).toEqual({ system: "android", browser: "chrome" });
  });

  it("offers steps or a file on every platform", () => {
    expect(shortcutSteps(detectPlatform(UA.safariMac))?.steps.join(" ")).toContain("Add to Dock");
    expect(shortcutSteps(detectPlatform(UA.chromeIphone))?.steps.join(" ")).toContain("Add to Home Screen");
    expect(shortcutSteps(detectPlatform(UA.firefoxLinux))).toBeNull();
    for (const userAgent of Object.values(UA)) {
      const platform = detectPlatform(userAgent);
      expect(shortcutSteps(platform) !== null || canUseShortcutFile(platform)).toBe(true);
    }
    expect(canUseShortcutFile(detectPlatform(UA.chromeAndroid))).toBe(false);
  });
});

describe("shortcut file", () => {
  it("accepts http and https addresses only", () => {
    expect(normalizeAddress("localhost:8787")).toBe("http://localhost:8787/");
    expect(normalizeAddress(" https://diagrams.example.test ")).toBe("https://diagrams.example.test/");
    expect(normalizeAddress("[::1]:9000")).toBe("http://[::1]:9000/");
    for (const bad of ["", "http://", "javascript:alert(1)", "file:///etc/hosts", "http://user:secret@localhost", "a b", "http://a\nb"]) {
      expect(normalizeAddress(bad)).toBeNull();
    }
  });

  it("names the file NerdGram1337 and escapes the address", () => {
    const address = normalizeAddress("http://localhost:8787/?a=1&b=<x>\"") ?? "";
    const mac = shortcutFile("mac", address);
    expect(mac.name).toBe("NerdGram1337.webloc");
    const plist = new DOMParser().parseFromString(mac.text, "text/xml");
    expect(plist.querySelector("string")?.textContent).toBe(address);
    for (const system of ["windows", "other"] as const) {
      const page = shortcutFile(system, address);
      expect(page.name).toBe("NerdGram1337.html");
      expect(page.text).not.toContain("<x>");
      expect(page.text).toContain('content="0; url=http://localhost:8787/?a=1&amp;b=');
    }
  });
});

describe("web app manifest", () => {
  it("names the app and ships each icon at its stated size", () => {
    const client = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const manifest = JSON.parse(readFileSync(path.join(client, "public/manifest.webmanifest"), "utf8")) as {
      name: string;
      short_name: string;
      start_url: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest).toMatchObject({ name: "NerdGram1337", short_name: "NerdGram1337", start_url: "/" });
    for (const icon of manifest.icons) {
      const png = readFileSync(path.join(client, "public", icon.src));
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
    const html = readFileSync(path.join(client, "index.html"), "utf8");
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('rel="apple-touch-icon"');
  });
});

describe("Add shortcut dialog", () => {
  let root: Root | null = null;
  afterEach(async () => {
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  async function show(): Promise<HTMLElement> {
    const container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    await act(async () => root?.render(<ShortcutHost />));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => openShortcutDialog());
    return document.querySelector<HTMLElement>('[role="dialog"]')!;
  }

  it("opens from the command palette", () => {
    const command = collectCommands({ ...EMPTY_COMMAND_HOST, query: "", navigate: () => undefined, route: "dashboard" }).find(
      (item) => item.id === "app.addShortcut",
    );
    expect(command?.title).toBe("Add shortcut");
  });

  it("starts with this address, reminds about the default, and rejects a bad one", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(UA.safariMac);
    const dialog = await show();
    const input = dialog.querySelector("input")!;
    expect(input.value).toBe(window.location.origin);
    expect(dialog.textContent).toContain("Add to the Dock from Safari");
    expect(dialog.querySelector(".shortcut-note")?.textContent).toContain("http://localhost:8787");
    const download = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Download shortcut")!;
    const type = async (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type("javascript:alert(1)");
    expect(download.disabled).toBe(true);
    expect(dialog.querySelector('[role="alert"]')).not.toBeNull();
    await type("localhost:9000");
    expect(download.disabled).toBe(false);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await act(async () => download.click());
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain("NerdGram1337.webloc");
  });

  it("shows the install button only while the browser offers it", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(UA.chromeWindows);
    watchInstallPrompt();
    const dialog = await show();
    const find = () => [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Install NerdGram1337");
    expect(find()).toBeUndefined();
    expect(dialog.textContent).toContain("Add from Chrome");
    const prompt = vi.fn(async () => undefined);
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    await act(async () => window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    await act(async () => find()!.click());
    expect(prompt).toHaveBeenCalledOnce();
    expect(find()).toBeUndefined();
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe("NerdGram1337 was added.");
  });
});
