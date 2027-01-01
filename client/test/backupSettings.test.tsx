/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackupSettings } from "../src/components/BackupSettings";
import { SettingsCardsProvider } from "../src/components/SettingsCard";
import type { BackupEntry, BackupRestorePreview, BackupStatus } from "../src/types";

const calls = vi.hoisted(() => ({
  backups: vi.fn(),
  saveBackupSettings: vi.fn(),
  runBackup: vi.fn(),
  suggestFolders: vi.fn(),
  previewBackup: vi.fn(),
  restoreBackup: vi.fn(),
}));
vi.mock("../src/api", () => ({ api: calls }));

const entry = (day: number, extra: Partial<BackupEntry> = {}): BackupEntry => ({
  name: `backup-${day}`,
  createdAt: `2026-01-${String(day).padStart(2, "0")}T12:00:00.000Z`,
  sizeBytes: 2048,
  own: true,
  beforeRestore: false,
  manifest: { createdAt: "", version: "3.5.10", instanceName: "", documents: 12, files: 30 },
  ...extra,
});
const base: BackupStatus = { folder: "/mnt/nas", folderSource: "saved", every: "daily", keep: 14, running: false, last: null, nextAt: null, folderError: null, backups: [] };
const preview: BackupRestorePreview = {
  name: "backup-9", createdAt: "", added: 2, changed: 1, same: 9, onlyHere: 4, settings: 3, open: [],
  paths: [{ path: "Sites/WAN.mmd", change: "changed" }, { path: "Sites/LAN.mmd", change: "added" }],
};

describe("Backups in Settings", () => {
  let host: HTMLElement;
  let root: Root;
  const text = () => document.body.textContent ?? "";
  const button = (name: string) =>
    [...document.querySelectorAll("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent)?.trim().startsWith(name)) as HTMLButtonElement;
  const click = async (element: HTMLElement) => act(async () => void element.click());
  const type = async (label: string, value: string) =>
    act(async () => {
      const id = [...document.querySelectorAll("label")].find((item) => item.textContent === label)!.htmlFor;
      const field = document.getElementById(id) as HTMLInputElement | HTMLSelectElement;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
      field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    });
  const show = async (status: Partial<BackupStatus>, props: { localPeer?: boolean; docker?: boolean } = {}) => {
    calls.backups.mockResolvedValue({ ...base, ...status });
    await act(async () => {
      root.render(
        <MemoryRouter>
          <SettingsCardsProvider ids={["backups"]} initialHash="#backups">
            <BackupSettings localPeer={props.localPeer ?? true} docker={props.docker ?? false} />
          </SettingsCardsProvider>
        </MemoryRouter>,
      );
    });
  };

  beforeEach(() => {
    localStorage.setItem("nerdgram.settingsCards", JSON.stringify({ backups: true }));
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    calls.previewBackup.mockResolvedValue(preview);
    calls.suggestFolders.mockResolvedValue({ folders: [] });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("starts with a folder, and saves only what changed", async () => {
    await show({ folder: null, folderSource: null });
    expect(text()).toContain("Choose a folder to start.");
    expect(button("Back up now").disabled).toBe(true);
    expect(button("Save").disabled).toBe(true);
    calls.saveBackupSettings.mockResolvedValue({ ...base, every: "weekly" });
    await type("Backup folder", " /mnt/nas ");
    await type("Back up", "weekly");
    await click(button("Save"));
    expect(calls.saveBackupSettings).toHaveBeenCalledWith({ folder: "/mnt/nas", every: "weekly", keep: 14 });
    expect(button("Back up now").disabled).toBe(false);
    await type("Backups to keep", "0");
    expect(button("Save").disabled).toBe(true);
  });

  it("explains why the folder is read-only", async () => {
    await show({ folderSource: "env" }, { docker: true });
    expect(text()).toContain("NERDGRAM_BACKUP_DIR sets this folder.");
    expect(document.querySelector<HTMLInputElement>('input[type="text"]')?.disabled).toBe(true);
    await act(async () => root.unmount());
    root = createRoot(host);
    await show({}, { localPeer: false });
    expect(text()).toContain("nerdgram backup set --folder");
    calls.saveBackupSettings.mockResolvedValue(base);
    await type("Backups to keep", "5");
    await click(button("Save"));
    expect(calls.saveBackupSettings).toHaveBeenCalledWith({ every: "daily", keep: 5 });
  });

  it("shows the mount steps in Docker until a folder is set", async () => {
    await show({ folder: null, folderSource: null }, { docker: true, localPeer: false });
    expect(text()).toContain("Mount a folder to start.");
    expect(document.querySelector('[data-testid="backup-docker-steps"]')?.textContent).toContain("NERDGRAM_BACKUP_DIR=/backups");
  });

  it("suggests folders, and opens one with the keyboard", async () => {
    const wait = () => act(async () => void (await new Promise((done) => setTimeout(done, 160))));
    await show({ folder: null, folderSource: null });
    const field = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const press = (key: string) => act(async () => void field.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    calls.suggestFolders.mockResolvedValue({ folders: [{ name: "media", path: "/media" }, { name: "mnt", path: "/mnt" }] });
    await act(async () => field.focus());
    await type("Backup folder", "/m");
    await wait();
    expect([...document.querySelectorAll('[role="option"]')].map((item) => item.textContent)).toEqual(["media", "mnt"]);
    expect(field.getAttribute("aria-expanded")).toBe("true");
    await press("ArrowDown");
    await press("ArrowDown");
    calls.suggestFolders.mockResolvedValue({ folders: [{ name: "nas", path: "/mnt/nas" }] });
    await press("Enter");
    expect(field.value).toBe("/mnt/");
    await wait();
    expect(calls.suggestFolders).toHaveBeenLastCalledWith("/mnt/");
    await press("Escape");
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(field.value).toBe("/mnt/");
  });

  it("shows a problem in the status, not only in a banner", async () => {
    await show({ last: { at: "", ok: false, message: "The backup folder is not there." }, backups: [entry(9)] });
    const status = document.querySelector<HTMLElement>('[data-testid="backup-status"]');
    expect(status?.dataset.state).toBe("attention");
    expect(status?.textContent).toContain("The backup folder is not there.");
  });

  it("lists the newest five first, and offers no restore for a damaged file", async () => {
    await show({ backups: [entry(9, { manifest: null }), ...[8, 7, 6, 5, 4, 3].map((day) => entry(day))] });
    expect(document.querySelectorAll('[data-testid="backup-row"]')).toHaveLength(5);
    expect(text()).toContain("12 documents · 2 KB");
    expect(button("Restore the backup").disabled).toBe(true);
    await click(button("Show all 7"));
    expect(document.querySelectorAll('[data-testid="backup-row"]')).toHaveLength(7);
  });

  it("previews a restore and defaults to the choice that changes nothing", async () => {
    await show({ backups: [entry(9)] });
    calls.restoreBackup.mockResolvedValue({ mode: "copy", written: 12, folder: "Restored 2026-01-10", safetyBackup: null });
    await click(button("Restore the backup"));
    expect(document.querySelector('[data-testid="restore-preview"]')).toBeNull();
    await click(document.querySelectorAll<HTMLElement>('input[name="restore-mode"]')[1]!);
    const counts = document.querySelector('[data-testid="restore-preview"]')?.textContent ?? "";
    expect(counts).toContain("Added2");
    expect(counts).toContain("Replaced1");
    expect(counts).toContain("Only here, kept4");
    expect(counts).toContain("And 1 more");
    await click(document.querySelectorAll<HTMLElement>('input[name="restore-mode"]')[0]!);
    await click(button("Restore into a new folder"));
    expect(calls.restoreBackup).toHaveBeenCalledWith("backup-9", "copy");
    expect(text()).toContain("Restored 12 files into the folder Restored 2026-01-10.");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("does not restore over a file that is open in an editor", async () => {
    calls.previewBackup.mockResolvedValue({ ...preview, open: ["Sites/WAN.mmd"] });
    await show({ backups: [entry(9)] });
    await click(button("Restore the backup"));
    await click(document.querySelectorAll<HTMLElement>('input[name="restore-mode"]')[1]!);
    expect(text()).toContain("Close Sites/WAN.mmd first.");
    expect(button("Restore over the library").disabled).toBe(true);
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(calls.restoreBackup).not.toHaveBeenCalled();
  });

  it("uses theme variables for every color", () => {
    const css = readFileSync(resolve(__dirname, "../src/index.css"), "utf8");
    const rules = css.match(/^\.[^{}]*backup-[^{}]*\{[^}]*\}/gm) ?? [];
    expect(rules.length).toBeGreaterThan(8);
    for (const rule of rules) expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });
});
