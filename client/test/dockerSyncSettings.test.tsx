/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { SettingsPage } from "../src/pages/SettingsPage";
import type { SyncStatus } from "../src/types";

const sync = {
  installKind: "docker" as "docker" | "git",
  local: false,
  status: signedIn(),
};

function signedIn(): SyncStatus {
  return {
    enabled: false,
    login: "octocat",
    clientId: "Iv1.abcdefgh",
    clientIdSource: "config",
    tokenSource: "file",
    repo: null,
    lastSyncAt: null,
    pending: false,
    ahead: 0,
    behind: 0,
    idleMs: 20_000,
    syncing: false,
    error: null,
    conflicts: [],
    device: null,
    docsUrl: "https://example.test/github-sync",
    mirror: ".nerdgram-git",
  };
}

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {},
  api: {
    version: vi.fn(async () => ({ installKind: sync.installKind, isLocalPeer: sync.local })),
    syncStatus: vi.fn(async () => sync.status),
    tree: vi.fn(async () => ({ tree: [] })),
    bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
    tokens: vi.fn(async () => ({ tokens: [] })),
    listenHost: vi.fn(async () => ({})),
    dataDir: vi.fn(async () => ({})),
    instance: vi.fn(async () => ({})),
    stylePresets: vi.fn(async () => ({ version: 1, defaultId: null, presets: [] })),
    diagramLint: vi.fn(async () => ({ diagrams: [], unreadable: [], muted: [] })),
  },
}));

vi.mock("../src/components/DataFolderSettings", () => ({ DataFolderSettings: () => null }));
vi.mock("../src/components/AppearanceSettings", () => ({ AppearanceSettings: () => null }));
vi.mock("../src/components/DateTimeFormatSettings", () => ({ DateTimeFormatSettings: () => null }));
vi.mock("../src/components/StylePresetsSettings", () => ({ StylePresetsSettings: () => null }));
vi.mock("../src/components/DiagramFolderSettings", () => ({ DiagramFolderSettings: () => null }));
vi.mock("../src/components/HostSettings", () => ({ HostSettings: () => null }));
vi.mock("../src/components/InstanceSettings", () => ({ InstanceSettings: () => null }));
vi.mock("../src/components/BookmarkManager", () => ({ BookmarkManager: () => null }));
vi.mock("../src/components/LintSettings", () => ({ LintSettings: () => null }));
vi.mock("../src/components/TokenSettings", () => ({ TokenSettings: () => null }));
vi.mock("../src/components/UpdateHost", () => ({ UpdateSettingsFields: () => null }));

const updates = {
  status: null,
  versionInfo: null,
  updateError: null,
  job: null,
  busy: false,
  checking: false,
  checkFeedback: null,
  notice: null,
  panel: null,
} as unknown as UpdateContextValue;

describe("Docker GitHub sync settings", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    sync.installKind = "docker";
    sync.local = false;
    sync.status = signedIn();
  });

  async function render(node: ReactNode) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              {node}
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  function buttons(): string[] {
    return [...document.querySelectorAll("button")].map((button) => (button.textContent ?? "").replace(/\s+/g, " ").trim());
  }

  it("shows Create repository in Docker and keeps Disconnect on the command line", async () => {
    await render(<SettingsPage />);
    const note = document.querySelector("[data-testid='docker-sync-note']")?.textContent ?? "";
    expect(buttons()).toContain("Create repository and sync");
    expect(buttons()).not.toContain("Disconnect");
    expect(buttons()).not.toContain("Connect to GitHub");
    expect(note).toContain("nerdgram sync login --client-id <id>");
    expect(note).toContain("nerdgram sync connect --name <repo>");
    expect(note).toContain("--confirm-non-empty");
    expect(note).toContain("nerdgram sync disconnect");
  });

  it("hides Disconnect after sync is on and still shows the docker exec command", async () => {
    sync.status = {
      ...signedIn(),
      enabled: true,
      repo: { owner: "octocat", name: "nerdgram-diagrams", private: true, htmlUrl: "https://github.com/octocat/nerdgram-diagrams" },
    };
    await render(<SettingsPage />);
    const note = document.querySelector("[data-testid='docker-sync-note']")?.textContent ?? "";
    expect(buttons()).not.toContain("Disconnect");
    expect(buttons()).not.toContain("Create repository and sync");
    expect(buttons()).toContain("Sync now");
    expect(note).toContain("nerdgram sync disconnect");
  });

  it("shows Disconnect on a Node install", async () => {
    sync.installKind = "git";
    sync.local = true;
    sync.status = {
      ...signedIn(),
      enabled: true,
      repo: { owner: "octocat", name: "nerdgram-diagrams", private: true, htmlUrl: "https://github.com/octocat/nerdgram-diagrams" },
    };
    await render(<SettingsPage />);
    expect(document.querySelector("[data-testid='docker-sync-note']")).toBeNull();
    expect(document.querySelector("[data-testid='remote-sync-note']")).toBeNull();
    expect(buttons()).toContain("Disconnect");
  });

  it("hides GitHub sign-in and Disconnect for a Node browser that is not local", async () => {
    sync.installKind = "git";
    sync.local = false;
    sync.status = {
      ...signedIn(),
      repo: { owner: "octocat", name: "kept", private: true, htmlUrl: "https://github.com/octocat/kept" },
    };
    await render(<SettingsPage />);
    const note = document.querySelector("[data-testid='remote-sync-note']")?.textContent ?? "";
    expect(note).toContain("GitHub sign-in and tokens can only be changed on the NerdGram machine");
    expect(note).not.toContain("docker exec");
    expect(buttons()).not.toContain("Connect to GitHub");
    expect(buttons()).not.toContain("Disconnect");
    expect(buttons()).toContain("Create repository and sync");
    const priv = document.querySelector("section.sync-card input[type='checkbox']") as HTMLInputElement | null;
    expect(priv?.checked).toBe(true);
    expect(priv?.disabled).toBe(true);
    const name = document.querySelector("#github-repo-name") as HTMLInputElement | null;
    expect(name?.disabled).toBe(true);
    expect(name?.value).toBe("kept");
  });
});
