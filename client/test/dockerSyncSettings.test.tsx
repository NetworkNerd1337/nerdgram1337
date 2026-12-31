/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
  /** Unset follows `local`, as it does everywhere but in a container published on 127.0.0.1. */
  syncLocal: undefined as boolean | undefined,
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
    documents: true,
    documentsLeftOut: 0,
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
  ApiError: class ApiError extends Error {
    code: string;
    constructor(message: string, code = "") {
      super(message);
      this.code = code;
    }
  },
  api: {
    version: vi.fn(async () => ({ installKind: sync.installKind, isLocalPeer: sync.local, isSyncLocal: sync.syncLocal ?? sync.local })),
    syncStatus: vi.fn(async () => sync.status),
    connectGithub: vi.fn(),
    setCommitAuthor: vi.fn(),
    setSyncDocuments: vi.fn(),
    resolveGithub: vi.fn(),
    setAutoPull: vi.fn(),
    setOpenWarnings: vi.fn(),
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

vi.mock("../src/components/BackupSettings", () => ({ BackupSettings: () => null }));
vi.mock("../src/components/DataFolderSettings", () => ({ DataFolderSettings: () => null }));
vi.mock("../src/components/AppearanceSettings", () => ({ AppearanceSettings: () => null }));
vi.mock("../src/components/DateTimeFormatSettings", () => ({ DateTimeFormatSettings: () => null }));
vi.mock("../src/components/StylePresetsSettings", () => ({ StylePresetsSettings: () => null }));
vi.mock("../src/components/DiagramFolderSettings", () => ({ DiagramFolderSettings: () => null }));
vi.mock("../src/components/HostSettings", () => ({ HostSettings: () => null }));
vi.mock("../src/components/HttpsSettings", () => ({ HttpsSettings: () => null }));
vi.mock("../src/components/TrustedServersSettings", () => ({ TrustedServersSettings: () => null }));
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
    sync.syncLocal = undefined;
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

  it("opens Full setup steps in a new tab", async () => {
    sync.local = true;
    sync.status = { ...signedIn(), tokenSource: null, docsUrl: "/docs/docs/github-sync.md" };
    await render(<SettingsPage />);
    const link = [...document.querySelectorAll("a")].find((item) => item.textContent === "Full setup steps");
    expect(link?.getAttribute("href")).toBe("/docs/docs/github-sync.md");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener");
  });

  it("opens every GitHub and Git server link in a new tab, so the page and its code stay open", async () => {
    sync.local = true;
    const expectNewTab = (href: string) => {
      const link = document.querySelector(`#github-sync a[href="${href}"], .sync-card a[href="${href}"]`);
      expect(link?.getAttribute("target"), href).toBe("_blank");
      expect(link?.getAttribute("rel"), href).toBe("noopener");
    };
    const signedOut = { ...signedIn(), login: null, tokenSource: null };

    sync.status = signedOut;
    await render(<SettingsPage />);
    expectNewTab("https://github.com/settings/applications/new");
    act(() => root?.unmount());

    sync.status = {
      ...signedOut,
      device: { userCode: "TEST-CODE", verificationUri: "https://github.com/login/device", expiresAt: "2099-01-01T00:00:00.000Z" },
    };
    await render(<SettingsPage />);
    expect(document.querySelector(".sync-code")?.textContent).toBe("TEST-CODE");
    expectNewTab("https://github.com/login/device");
    act(() => root?.unmount());

    sync.status = connected();
    await render(<SettingsPage />);
    expectNewTab("https://github.com/octocat/nerdgram-diagrams");
    act(() => root?.unmount());

    sync.status = {
      ...signedIn(),
      provider: "git",
      place: "git.example.com",
      server: { url: "https://git.example.com/a.git", branch: "main", signIn: "token", username: null, commitName: null, commitEmail: null },
    };
    await render(<SettingsPage />);
    expectNewTab("https://git.example.com/a.git");
  });

  it("signs in on the page in a container published on 127.0.0.1, and says how to allow it otherwise", async () => {
    sync.syncLocal = true;
    sync.status = { ...signedIn(), login: null, tokenSource: null };
    await render(<SettingsPage />);
    expect(buttons()).toContain("Connect to GitHub");
    expect(document.querySelector("[data-testid='docker-sync-note']")).toBeNull();
    act(() => root?.unmount());

    sync.syncLocal = false;
    await render(<SettingsPage />);
    expect(buttons()).not.toContain("Connect to GitHub");
    expect(document.querySelector("[data-testid='docker-sync-note']")?.textContent).toContain('NERDGRAM_LOOPBACK_PUBLISH: "1"');
    act(() => root?.unmount());

    sync.installKind = "git";
    await render(<SettingsPage />);
    expect(document.querySelector("[data-testid='remote-sync-note']")?.textContent).not.toContain("NERDGRAM_LOOPBACK_PUBLISH");
  });

  it("shows Create repository in Docker and keeps Disconnect on the command line", async () => {
    await render(<SettingsPage />);
    const note = document.querySelector("[data-testid='docker-sync-note']")?.textContent ?? "";
    expect(buttons()).toContain("Create repository and sync");
    expect(buttons()).not.toContain("Disconnect");
    expect(buttons()).not.toContain("Connect to GitHub");
    expect(note).toContain("docker exec nerdgram1337 nerdgram sync login --client-id <Client ID>");
    expect(note).toContain("docker exec nerdgram1337 nerdgram sync connect --name <repo>");
    expect(note).toContain("docker exec nerdgram1337 nerdgram sync status");
    expect(note).toContain("--public");
    expect(note).toContain("--confirm-non-empty");
    expect(note).toContain("nerdgram sync disconnect");
    expect(note).toContain("Expire user access tokens");
    expect(document.querySelectorAll("[data-testid='docker-sync-note'] .sync-steps li")).toHaveLength(4);
    const guide = [...document.querySelectorAll("[data-testid='docker-sync-note'] a.docs-link")].find((link) =>
      link.textContent?.includes("Setup guide"),
    );
    expect(guide?.getAttribute("href")).toBe("https://example.test/github-sync");
    const oauth = [...document.querySelectorAll("[data-testid='docker-sync-note'] a.docs-link")].find((link) =>
      link.getAttribute("href")?.includes("github.com/settings/developers"),
    );
    expect(oauth?.className).toContain("docs-link");
  });

  it("turns automatic pull on from a browser outside the container, and says when conflicts are settled", async () => {
    const { api } = await import("../src/api");
    const conflict = { path: "A.mmd", reason: "both_changed" as const, locked: false, localPreview: "a", remotePreview: "b" };
    sync.status = { ...signedIn(), enabled: true, place: "GitHub", autoPull: false };
    vi.mocked(api.setAutoPull).mockImplementation(async (on) => (sync.status = { ...sync.status, autoPull: on, conflicts: [conflict] }));
    vi.mocked(api.resolveGithub).mockImplementation(async () => (sync.status = { ...sync.status, conflicts: [] }));
    await render(<SettingsPage />);
    const toggle = () => document.querySelector("[data-testid='sync-auto-pull']") as HTMLInputElement;
    expect(toggle().checked).toBe(false);
    await act(async () => toggle().click());
    expect(api.setAutoPull).toHaveBeenCalledWith(true);
    expect(toggle().checked).toBe(true);
    expect(document.querySelector("#sync-conflicts")?.textContent).toContain("Automatic pull is paused");
    await act(async () => [...document.querySelectorAll("button")].find((item) => item.textContent === "Keep local")!.click());
    expect(document.querySelector("#sync-conflicts")).toBeNull();
    expect(document.querySelector(".status-banner")?.textContent).toContain("Automatic pull is running again");
  });

  it("offers open file warnings only while automatic pull is on", async () => {
    const { api } = await import("../src/api");
    sync.status = { ...signedIn(), enabled: true, place: "GitHub", autoPull: false, openWarnings: true };
    vi.mocked(api.setAutoPull).mockImplementation(async (on) => (sync.status = { ...sync.status, autoPull: on, openWarnings: false }));
    vi.mocked(api.setOpenWarnings).mockImplementation(
      async (on) => (sync.status = { ...sync.status, openWarnings: on, openElsewhere: { state: "ok", refused: on, files: [] } }),
    );
    await render(<SettingsPage />);
    const toggle = () => document.querySelector<HTMLInputElement>("[data-testid='sync-open-warnings']");
    expect(toggle()).toBeNull();
    await act(async () => document.querySelector<HTMLInputElement>("[data-testid='sync-auto-pull']")!.click());
    expect(toggle()?.checked).toBe(false);
    expect(document.querySelector("[data-testid='sync-open-refused']")).toBeNull();
    await act(async () => toggle()!.click());
    expect(api.setOpenWarnings).toHaveBeenCalledWith(true);
    expect(toggle()?.checked).toBe(true);
    expect(document.querySelector("[data-testid='sync-open-refused']")?.textContent).toContain("GitHub did not accept");
  });

  it("asks before it combines a repository that has files", async () => {
    const { api, ApiError } = await import("../src/api");
    const connect = vi.mocked(api.connectGithub);
    connect.mockRejectedValueOnce(new (ApiError as unknown as new (message: string, code: string) => Error)("has commits", "repo_not_empty"));
    connect.mockResolvedValueOnce({ ...signedIn(), enabled: true, conflicts: [{ path: "A.mmd", reason: "both_changed", locked: false, localPreview: "a", remotePreview: "b" }] });
    sync.local = true;
    await render(<SettingsPage />);
    const button = () => [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Create repository and sync"))!;
    await act(async () => button().click());
    const confirm = [...document.querySelectorAll("label.sync-check")].find((label) => label.textContent?.includes("Combine them"));
    expect(confirm).toBeTruthy();
    expect(button().disabled).toBe(true);
    await act(async () => confirm!.querySelector("input")!.click());
    await act(async () => button().click());
    expect(connect).toHaveBeenLastCalledWith(expect.objectContaining({ confirmNonEmpty: true }));
    expect(document.querySelector(".status-banner")?.textContent).toContain("Choose which copy to keep");
  });

  it("uses a repository that belongs to a team, and says who commits will name", async () => {
    const { api } = await import("../src/api");
    const connect = vi.mocked(api.connectGithub);
    connect.mockReset().mockResolvedValue({ ...signedIn(), enabled: true });
    sync.local = true;
    sync.status = { ...signedIn(), commitAuthor: { name: "octocat", email: "7+octocat@users.noreply.github.com" } };
    await render(<SettingsPage />);
    expect(document.body.textContent).toContain("Commits will carry octocat <7+octocat@users.noreply.github.com>.");
    const name = document.querySelector("#github-repo-name") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(name, "acme/network");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(buttons()).not.toContain("Create repository and sync");
    await press("Use repository and sync");
    expect(connect).toHaveBeenLastCalledWith(expect.objectContaining({ name: "acme/network", private: true }));
  });

  it("explains how to share a repository, before and after it is connected", async () => {
    sync.local = true;
    sync.status = signedIn();
    await render(<SettingsPage />);
    const help = () => document.querySelector("#github-repo-help")!.textContent;
    const dialog = () => document.querySelector("[role='dialog']");
    expect(help()).toContain("your own account: octocat/nerdgram-diagrams");
    const name = document.querySelector("#github-repo-name") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(name, "acme/network");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(help()).toContain("already exists");
    expect(help()).not.toContain("own account");
    await press("How to share");
    expect(dialog()?.textContent).toContain("Accept the invitation");
    expect(dialog()?.textContent).toContain("owner/repository");
    expect(dialog()?.querySelector("a[href^='https://github.com']")).toBeNull();
    await press("Done");
    expect(dialog()).toBeNull();
    act(() => root?.unmount());

    sync.status = connected();
    await render(<SettingsPage />);
    await press("How to share");
    expect(dialog()?.querySelector(".sync-share-name")?.textContent).toBe("octocat/nerdgram-diagrams");
    expect(dialog()?.querySelector("a[href='https://github.com/octocat/nerdgram-diagrams/settings/access']")).toBeTruthy();
    act(() => root?.unmount());

    // Another Git server has its own way to give access.
    sync.status = { ...connected(), provider: "git", place: "git.example.com" };
    await render(<SettingsPage />);
    expect(buttons()).not.toContain("How to share");
  });

  it("shows the full repository name and the commit identity, and changes it for another server", async () => {
    const { api } = await import("../src/api");
    sync.local = true;
    sync.status = { ...connected(), commitAuthor: { name: "octocat", email: "7+octocat@users.noreply.github.com" } };
    await render(<SettingsPage />);
    const grid = () => document.querySelector(".sync-grid")?.textContent ?? "";
    expect(grid()).toContain("octocat/nerdgram-diagrams");
    expect(grid()).toContain("octocat <7+octocat@users.noreply.github.com>");
    expect(document.querySelector("[data-testid='commit-author-form']")).toBeNull();
    act(() => root?.unmount());

    const save = vi.mocked(api.setCommitAuthor).mockResolvedValue(connected());
    sync.status = {
      ...connected(),
      provider: "git",
      place: "git.example.com",
      server: { url: "https://git.example.com/a.git", branch: "main", signIn: "token", username: null, commitName: "Casey", commitEmail: null },
      commitAuthor: { name: "Casey", email: "nerdgram@localhost" },
    };
    await render(<SettingsPage />);
    const inputs = [...document.querySelectorAll<HTMLInputElement>("[data-testid='commit-author-form'] input")];
    expect(inputs.map((item) => item.value)).toEqual(["Casey", ""]);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(inputs[1], "casey@example.com");
      inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Save commit name");
    expect(save).toHaveBeenCalledWith({ name: "Casey", email: "casey@example.com" });
  });

  const connected = (): SyncStatus => ({
    ...signedIn(),
    enabled: true,
    repo: { owner: "octocat", name: "nerdgram-diagrams", private: true, htmlUrl: "https://github.com/octocat/nerdgram-diagrams" },
  });
  const press = (label: string) =>
    act(async () => [...document.querySelectorAll("button")].filter((item) => item.textContent?.trim() === label).at(-1)!.click());

  it("asks an install that was already connected before it sends tool documents", async () => {
    const { api } = await import("../src/api");
    const choose = vi.mocked(api.setSyncDocuments);
    choose.mockReset().mockResolvedValue(connected());
    sync.status = { ...connected(), documents: null, documentsLeftOut: 3 };
    await render(<SettingsPage />);
    expect(document.querySelector("[data-testid='sync-documents-ask']")?.textContent).toContain("This library has 3 that are not backed up");
    expect(document.querySelector("[data-testid='sync-documents']")).toBeNull();

    await press("Include them");
    expect(document.querySelector("[role='alertdialog'], [role='dialog']")?.textContent).toContain("octocat/nerdgram-diagrams");
    expect(choose).not.toHaveBeenCalled();
    await press("Include them");
    expect(choose).toHaveBeenLastCalledWith(true);
    await press("Leave them out");
    expect(choose).toHaveBeenLastCalledWith(false);
  });

  it("warns that a public repository can be read by anyone", async () => {
    const status = connected();
    sync.status = { ...status, documents: false, repo: { ...status.repo!, private: false } };
    await render(<SettingsPage />);
    await act(async () => (document.querySelector("[data-testid='sync-documents']") as HTMLInputElement).click());
    expect(document.querySelector("[role='alertdialog'], [role='dialog']")?.textContent).toContain("This repository is public, so anyone can read them.");
    await press("Cancel");
    expect((document.querySelector("[data-testid='sync-documents']") as HTMLInputElement).checked).toBe(false);
  });

  it("offers only the choices that make sense for a damaged or deleted copy", async () => {
    const conflict = { locked: false, localPreview: "a", remotePreview: "b" };
    sync.status = {
      ...connected(),
      error: { code: "conflicts", message: "Choose which copy to keep." },
      conflicts: [
        { ...conflict, path: "Room.racks.json", reason: "damaged" },
        { ...conflict, path: "WAN.circuits.json", reason: "documents_missing", remotePreview: null },
        { ...conflict, path: "Core.mmd", reason: "both_changed" },
      ],
    };
    await render(<SettingsPage />);
    const cards = [...document.querySelectorAll(".sync-conflict")];
    expect(cards.map((card) => [...card.querySelectorAll("button")].filter((button) => !button.disabled).map((button) => button.textContent?.trim()))).toEqual([
      ["Keep local", "Use GitHub copy"],
      ["Keep local", "Use GitHub copy"],
      ["Keep local", "Keep both", "Use GitHub copy"],
    ]);
    expect(cards[1]?.textContent).toContain("An older NerdGram release");
    expect(document.querySelector("[data-testid='github-sync-status']")?.textContent).toContain("Choose which copy to keep");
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
    expect(note).toContain("nerdgram sync login --client-id <Client ID>");
    expect(note).toContain("nerdgram sync connect --name <repo>");
    expect(note).toContain("nerdgram sync status");
    expect(note).not.toContain("docker exec");
    expect(buttons()).not.toContain("Connect to GitHub");
    expect(buttons()).not.toContain("Disconnect");
    expect(buttons()).toContain("Use repository and sync");
    const priv = document.querySelector("section.sync-card input[type='checkbox']") as HTMLInputElement | null;
    expect(priv?.checked).toBe(true);
    expect(priv?.disabled).toBe(true);
    const name = document.querySelector("#github-repo-name") as HTMLInputElement | null;
    expect(name?.disabled).toBe(true);
    expect(name?.value).toBe("octocat/kept");
  });

  it("shows Not set up once and keeps the local sign-in form on this machine", async () => {
    sync.installKind = "git";
    sync.local = true;
    sync.status = {
      ...signedIn(),
      login: null,
      clientId: null,
      clientIdSource: null,
      tokenSource: null,
    };
    await render(<SettingsPage />);
    const card = document.querySelector("#github-sync")?.textContent ?? "";
    expect(card.split("Not set up").length - 1).toBe(1);
    expect(document.querySelector("[data-testid='github-sync-status']")).toBeNull();
    expect(card).toContain("Create an OAuth app");
    expect(card).not.toContain("Create a GitHub OAuth app");
    expect(buttons()).toContain("Connect to GitHub");
  });

  it("shows one Not set up badge and numbered Docker steps before sign-in", async () => {
    sync.status = {
      ...signedIn(),
      login: null,
      clientId: null,
      clientIdSource: null,
      tokenSource: null,
    };
    await render(<SettingsPage />);
    const card = document.querySelector("#github-sync")?.textContent ?? "";
    expect(card.split("Not set up").length - 1).toBe(1);
    expect(card).toContain("Create a GitHub OAuth app");
    expect(card).toContain("No client secret is needed");
    expect(buttons()).not.toContain("Connect to GitHub");
  });

  it("uses worded fold buttons and keeps the description under the header", async () => {
    await render(<SettingsPage />);
    const header = document.querySelector(".reference-top-left");
    expect(header?.querySelector("h1")?.textContent).toBe("Settings");
    expect(header?.querySelector("svg, img")).toBeNull();
    expect(header?.textContent).not.toContain("How NerdGram looks");
    expect(document.querySelector(".page-intro")?.textContent).toContain("How NerdGram looks");
    const fold = [...document.querySelectorAll(".settings-nav .tree-fold-button")].map((button) => button.textContent);
    expect(fold).toEqual(["Expand all", "Collapse all"]);
    await act(async () => {
      document.querySelector<HTMLButtonElement>(".settings-nav .tree-fold-button")?.click();
    });
    const cards = [...document.querySelectorAll(".settings-card")];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((card) => !card.classList.contains("is-collapsed"))).toBe(true);
  });

  it("puts the cards in four groups, and the links along the top in the same groups and order", async () => {
    await render(<SettingsPage />);
    const groups = [...document.querySelectorAll(".settings-group")].map((group) => ({
      title: group.querySelector("h2")?.textContent,
      cards: [...group.querySelectorAll(".settings-card")].map((card) => [card.id, card.querySelector(".settings-card-title")?.textContent]),
    }));
    expect(groups.map((group) => group.title)).toEqual(["Look and feel", "Files and sync", "Network and security", "This app"]);
    expect(groups.flatMap((group) => group.cards)).toHaveLength(document.querySelectorAll(".settings-card").length);
    const links = [...document.querySelectorAll(".settings-nav-group")].map((group) => ({
      title: group.querySelector(".settings-nav-group-label")?.textContent,
      cards: [...group.querySelectorAll("a")].map((link) => [link.getAttribute("href")?.slice(1), link.getAttribute("aria-label")]),
    }));
    // Some cards are mocked away in this file. The browser test P16 compares all of them.
    const shown = links.map((group) => ({ ...group, cards: group.cards.filter(([id]) => document.getElementById(id ?? "")) }));
    expect(shown).toEqual(groups);
    expect(links[2]?.cards.slice(1, 3)).toEqual([["https", "HTTPS for NerdGram"], ["trusted-servers", "Servers NerdGram trusts"]]);
  });

  it("uses short jump labels with the full card title as the accessible name", async () => {
    await render(<SettingsPage />);
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".settings-nav-links a")];
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Look",
      "Dates",
      "Presets",
      "Data",
      "Folder",
      "Backups",
      "Sync",
      "Address",
      "HTTPS",
      "Trusted",
      "Tokens",
      "Name",
      "Checks",
      "Bookmarks",
      "Shortcut",
      "Updates",
    ]);
    expect(links[0]?.getAttribute("aria-label")).toBe("Appearance");
    expect(links[0]?.getAttribute("title")).toBe("Appearance");
    expect(links.at(-1)?.getAttribute("aria-label")).toBe("App updates");
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "Expand all")).toBe(true);
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "Collapse all")).toBe(true);
    const css = readFileSync(resolve("src/index.css"), "utf8");
    expect(css).toMatch(/\.settings-nav \{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.settings-nav-links \{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.settings-nav-links \{[^}]*overflow-x:\s*auto/);
  });
});
