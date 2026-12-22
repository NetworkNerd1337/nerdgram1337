/** Browser shortcuts and Home Screen icons. NerdGram installs nothing itself: the browser does it. */

export const SHORTCUT_NAME = "NerdGram1337";
export const DEFAULT_ADDRESS = "http://localhost:8787";
export const SHORTCUT_EVENT = "nerdgram:add-shortcut";

export type ShortcutSystem = "ios" | "android" | "mac" | "windows" | "other";
export type ShortcutBrowser = "chrome" | "edge" | "firefox" | "safari" | "other";
export type ShortcutPlatform = { system: ShortcutSystem; browser: ShortcutBrowser };
export type ShortcutSteps = { title: string; steps: string[] };
export type ShortcutFile = { name: string; type: string; text: string };

export function detectPlatform(userAgent: string, maxTouchPoints = 0): ShortcutPlatform {
  return { system: detectSystem(userAgent, maxTouchPoints), browser: detectBrowser(userAgent) };
}

function detectSystem(userAgent: string, maxTouchPoints: number): ShortcutSystem {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  // Safari on an iPad says it is a Mac. No Mac has a touch screen.
  if (/Macintosh/.test(userAgent)) return maxTouchPoints > 1 ? "ios" : "mac";
  if (/Windows/.test(userAgent)) return "windows";
  return "other";
}

function detectBrowser(userAgent: string): ShortcutBrowser {
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return "edge";
  if (/Firefox\/|FxiOS\//.test(userAgent)) return "firefox";
  if (/Chrome\/|CriOS\/|Chromium\//.test(userAgent)) return "chrome";
  if (/Safari\//.test(userAgent)) return "safari";
  return "other";
}

/** What to click when the browser does not give the page an install button. Null when only the file works. */
export function shortcutSteps({ system, browser }: ShortcutPlatform): ShortcutSteps | null {
  if (system === "ios") {
    return {
      title: "Add to the Home Screen",
      steps: [
        "Tap the browser's Share button.",
        "Tap Add to Home Screen. You may have to scroll down or tap More to see it.",
        `Keep the name ${SHORTCUT_NAME}, then tap Add.`,
      ],
    };
  }
  if (system === "android") {
    return {
      title: "Add to the Home screen",
      steps: ["Open the browser menu.", "Tap Add to Home screen. Some browsers call it Install.", `Keep the name ${SHORTCUT_NAME}, then confirm.`],
    };
  }
  if (browser === "safari" && system === "mac") {
    return {
      title: "Add to the Dock from Safari",
      steps: ["In the menu bar, open File, then choose Add to Dock. This needs macOS Sonoma or later.", `Keep the name ${SHORTCUT_NAME}, then click Add.`],
    };
  }
  if (browser === "chrome") {
    return {
      title: "Add from Chrome",
      steps: [
        "Open the menu at the top right of the window.",
        "Choose Cast, save, and share, then Install page as app.",
        `Keep the name ${SHORTCUT_NAME}, then click Install.`,
      ],
    };
  }
  if (browser === "edge") {
    return {
      title: "Add from Edge",
      steps: [
        "Open the menu at the top right of the window.",
        "Choose Apps, then Install this site as an app. Apps may be under More tools.",
        `Keep the name ${SHORTCUT_NAME}, then click Install.`,
      ],
    };
  }
  return null;
}

/** A phone or tablet cannot use a downloaded shortcut file. */
export function canUseShortcutFile({ system }: ShortcutPlatform): boolean {
  return system !== "ios" && system !== "android";
}

/** The address to open, or null when it is not a plain http or https address. */
export function normalizeAddress(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname || url.username || url.password) return null;
  return url.href;
}

function escapeMarkup(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** A file that opens the address in the default browser. `address` comes from normalizeAddress. */
export function shortcutFile(system: ShortcutSystem, address: string): ShortcutFile {
  const safe = escapeMarkup(address);
  if (system === "mac") {
    return {
      name: `${SHORTCUT_NAME}.webloc`,
      type: "application/octet-stream",
      text: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>URL</key>
	<string>${safe}</string>
</dict>
</plist>
`,
    };
  }
  // Windows warns about a downloaded .url file, and a Linux .desktop file has to be marked as trusted. A page opens on both.
  return {
    name: `${SHORTCUT_NAME}.html`,
    type: "text/html",
    text: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${safe}">
<title>${SHORTCUT_NAME}</title>
</head>
<body><p><a href="${safe}">Open ${SHORTCUT_NAME}</a></p></body>
</html>
`,
  };
}

/** Chrome and Edge send this event when the page can be installed. TypeScript's DOM types do not have it. */
type InstallPromptEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };

let pending: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setPending(next: InstallPromptEvent | null): void {
  pending = next;
  for (const listener of listeners) listener();
}

/** Runs before the first render, because the browser sends the event once, soon after the page loads. */
export function watchInstallPrompt(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    setPending(event as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => setPending(null));
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function installPromptReady(): boolean {
  return pending !== null;
}

/** Shows the browser's own confirmation. True when the user accepted. The browser allows each event once. */
export async function showInstallPrompt(): Promise<boolean> {
  const event = pending;
  if (!event) return false;
  setPending(null);
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
}

/** True when this window was opened from an installed shortcut. */
export function openedFromShortcut(): boolean {
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
}

export function openShortcutDialog(): void {
  window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT));
}
