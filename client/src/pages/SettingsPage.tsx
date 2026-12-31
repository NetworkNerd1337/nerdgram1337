import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { ApiError, api } from "../api";
import { HeaderActions } from "../components/HeaderActions";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { WorkspaceSidebar } from "../components/WorkspaceSidebar";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";
import { Modal } from "../components/Modal";
import { DataFolderSettings } from "../components/DataFolderSettings";
import { AppearanceSettings } from "../components/AppearanceSettings";
import { DateTimeFormatSettings } from "../components/DateTimeFormatSettings";
import { StylePresetsSettings } from "../components/StylePresetsSettings";
import { DiagramFolderSettings } from "../components/DiagramFolderSettings";
import { HostSettings } from "../components/HostSettings";
import { HttpsSettings } from "../components/HttpsSettings";
import { InstanceSettings } from "../components/InstanceSettings";
import { BookmarkManager } from "../components/BookmarkManager";
import { LintSettings } from "../components/LintSettings";
import { TokenSettings } from "../components/TokenSettings";
import { CommitAuthorForm, GitServerForm } from "../components/GitServerForm";
import { UpdateSettingsFields } from "../components/UpdateHost";
import { DocsLink } from "../components/DocsLink";
import { ShortcutSettings } from "../components/ShortcutHost";
import { SettingsCard, SettingsCardsProvider } from "../components/SettingsCard";
import { useSettingsCards } from "../lib/settingsCardModel";
import { BackupSettings } from "../components/BackupSettings";
import { TrustedServersSettings } from "../components/TrustedServersSettings";
import { SettingsColumns } from "../components/SettingsColumns";
import type { SyncStatus } from "../types";
import { confirmChoice } from "../lib/confirmChoice";
import { publishSyncStatus, SYNC_CONFLICTS_ID, SYNC_FINISH_ID, syncWaitingText } from "../lib/syncSummary";
import { SyncNetworkNotice } from "../components/SyncNetworkNotice";
import { SyncShareCallout } from "../components/SyncShareGuide";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { SYNC_DOCUMENTS_LABEL, SYNC_DOCUMENTS_NOTE, githubSyncStatusCopy, syncConflictText, syncRepoName } from "../lib/githubSyncStatus";
import { formatDateTime } from "../lib/formatTime";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";

const DOCS = "/docs/docs/github-sync.md";

/** The groups on the page, and the same groups in the links along the top: card id, short label, card title. */
const SETTINGS_GROUPS = [
  {
    id: "look",
    title: "Look and feel",
    links: [
      ["appearance", "Look", "Appearance"],
      ["date-time", "Dates", "Date and time format"],
      ["style-presets", "Presets", "Style presets"],
    ],
  },
  {
    id: "files",
    title: "Files and sync",
    links: [
      ["data-folder", "Data", "Data folder"],
      ["diagram-folder", "Folder", "Diagram folder"],
      ["backups", "Backups", "Backups"],
      ["github-sync", "Sync", "Git sync"],
    ],
  },
  {
    id: "network",
    title: "Network and security",
    links: [
      ["host", "Address", "Address and port"],
      ["https", "HTTPS", "HTTPS for NerdGram"],
      ["trusted-servers", "Trusted", "Servers NerdGram trusts"],
      ["tokens", "Tokens", "Automation tokens"],
    ],
  },
  {
    id: "app",
    title: "This app",
    links: [
      ["instance", "Name", "Instance name"],
      ["diagram-checks", "Checks", "Diagram checks"],
      ["bookmarks", "Bookmarks", "Bookmarks"],
      ["shortcut", "Shortcut", "Shortcut"],
      ["app-updates", "Updates", "App updates"],
    ],
  },
] as const;

type SettingsGroupId = (typeof SETTINGS_GROUPS)[number]["id"];

const SETTINGS_CARD_IDS: readonly string[] = SETTINGS_GROUPS.flatMap((group) => group.links.map(([id]) => id));

function SettingsGroup({ id, children }: { id: SettingsGroupId; children: ReactNode }) {
  const headingId = `settings-group-${id}`;
  return (
    <section className="settings-group" aria-labelledby={headingId}>
      <h2 className="settings-group-heading" id={headingId}>
        {SETTINGS_GROUPS.find((group) => group.id === id)?.title}
      </h2>
      {children}
    </section>
  );
}

function syncCli(docker: boolean, args: string): string {
  const command = `nerdgram ${args}`;
  return docker ? `docker exec nerdgram1337 ${command}` : command;
}

function SettingsAnchorBar() {
  const cards = useSettingsCards();
  const strip = useRef<HTMLDivElement>(null);
  const current = cards?.spyId ?? null;

  // Only the strip scrolls. scrollIntoView could also move the page.
  useEffect(() => {
    const box = strip.current;
    const link = box?.querySelector('[aria-current="true"]');
    if (!box || !link) return;
    const outer = box.getBoundingClientRect();
    const inner = link.getBoundingClientRect();
    if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
    else if (inner.left < outer.left) box.scrollLeft += inner.left - outer.left;
  }, [current]);

  return (
    <nav className="settings-nav" aria-label="Settings sections">
      <div className="tree-fold-control" role="group" aria-label="Settings cards">
        <button type="button" className="tree-fold-button" onClick={() => cards?.setAll(SETTINGS_CARD_IDS, true)}>
          Expand all
        </button>
        <button type="button" className="tree-fold-button" onClick={() => cards?.setAll(SETTINGS_CARD_IDS, false)}>
          Collapse all
        </button>
      </div>
      <div className="settings-nav-links" ref={strip}>
        {SETTINGS_GROUPS.map((group) => (
          <div key={group.id} className="settings-nav-group" role="group" aria-labelledby={`settings-nav-${group.id}`}>
            <span className="settings-nav-group-label" id={`settings-nav-${group.id}`}>{group.title}</span>
            <div className="settings-nav-group-links">
                {group.links.map(([id, label, title]) => (
                  <a
                    key={id}
                    href={`#${id}`}
                    aria-label={title}
                    title={title}
                    aria-current={cards?.spyId === id ? "true" : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      cards?.focus(id);
                      window.history.replaceState(null, "", `#${id}`);
                    }}
                    onFocus={(event) => {
                      event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                    }}
                  >
                    {label}
                  </a>
                ))}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}

const SERVER_PUBLIC = "The server shows this repository without a sign-in, so anyone who can reach the server can read it.";

/** Signed in to another Git server. Nothing has been copied yet. */
function ServerStart({
  status,
  server,
  local,
  busy,
  includeDocuments,
  setIncludeDocuments,
  needsConfirm,
  confirmNonEmpty,
  setConfirmNonEmpty,
  onStart,
  onStartOver,
}: {
  status: SyncStatus;
  server: NonNullable<SyncStatus["server"]>;
  local: boolean;
  busy: boolean;
  includeDocuments: boolean;
  setIncludeDocuments: (next: boolean) => void;
  needsConfirm: boolean;
  confirmNonEmpty: boolean;
  setConfirmNonEmpty: (next: boolean) => void;
  onStart: () => void;
  onStartOver: () => void;
}) {
  const open = status.repo?.private === false;
  return (
    <section className="sync-card" id={SYNC_FINISH_ID} tabIndex={-1} aria-labelledby="sync-finish-heading" data-testid="git-server-start">
      <h3 id="sync-finish-heading">Start syncing</h3>
      <p>
        Signed in to <strong>{status.place}</strong>.{" "}
        {status.tokenSource === "env"
          ? "The access token comes from NERDGRAM_GIT_TOKEN and is not written to disk."
          : "The access token is stored on this computer and is not shown here."}
      </p>
      <dl className="sync-grid">
        <div>
          <dt>Repository</dt>
          <dd>
            <DocsLink href={status.repo?.htmlUrl ?? server.url}>{server.url}</DocsLink>
          </dd>
        </div>
        <div>
          <dt>Branch</dt>
          <dd>{server.branch}</dd>
        </div>
      </dl>
      {open ? <p>{SERVER_PUBLIC}</p> : null}
      <label className="sync-check">
        <input type="checkbox" checked={includeDocuments} onChange={(event) => setIncludeDocuments(event.target.checked)} />
        {SYNC_DOCUMENTS_LABEL}
      </label>
      {includeDocuments ? <p>{SYNC_DOCUMENTS_NOTE}</p> : null}
      {needsConfirm ? (
        <label className="sync-check">
          <input type="checkbox" checked={confirmNonEmpty} onChange={(event) => setConfirmNonEmpty(event.target.checked)} />
          This repository already has files. Combine them with the ones on this computer. If both have a different file
          with the same name, I choose which to keep.
        </label>
      ) : null}
      <div className="modal-actions">
        {local ? (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onStartOver}>
            Start over
          </button>
        ) : null}
        <button type="button" className="btn btn-primary" disabled={busy || (needsConfirm && !confirmNonEmpty)} onClick={onStart}>
          Start syncing
        </button>
      </div>
    </section>
  );
}

/** A container published on 127.0.0.1 can allow the browser, but only the person who started it can say so. */
function DockerSignInHere() {
  return (
    <p>
      To sign in on this page instead, the container&apos;s port must be published on <code>127.0.0.1</code> only. Add{" "}
      <code>NERDGRAM_LOOPBACK_PUBLISH: &quot;1&quot;</code> under <code>environment</code> in <code>compose.yaml</code>, run{" "}
      <code>docker compose up -d</code>, and open NerdGram at <code>127.0.0.1</code>. Do not add it when other computers
      can reach that port. It has no effect while <code>NERDGRAM_ALLOWED_HOSTS</code> is set.
    </p>
  );
}

function RemoteSyncSteps({ docker, docs, other }: { docker: boolean; docs: string; other: boolean }) {
  const login = syncCli(docker, "sync login --client-id <Client ID>");
  const connect = syncCli(docker, "sync connect --name <repo>");
  const connectShared = syncCli(docker, "sync connect --name <owner>/<repo>");
  const status = syncCli(docker, "sync status");
  const disconnect = syncCli(docker, "sync disconnect");
  const connectPublic = syncCli(docker, "sync connect --name <repo> --public");
  // The token is typed at a prompt, so Docker needs a terminal.
  const server = syncCli(docker, "sync server <address>").replace("docker exec ", "docker exec -it ");
  if (other) {
    return (
      <div data-testid={docker ? "docker-sync-note" : "remote-sync-note"}>
        <p>Sign-in and tokens can only be changed on the NerdGram machine.</p>
        {docker ? <DockerSignInHere /> : null}
        <ul className="sync-steps">
          <li>
            See the state: <code>{status}</code>
          </li>
          <li>
            Disconnect, or use another server: <code>{disconnect}</code>
          </li>
        </ul>
        <p>
          <DocsLink href={docs}>Setup guide</DocsLink>
        </p>
      </div>
    );
  }
  return (
    <div data-testid={docker ? "docker-sync-note" : "remote-sync-note"}>
      <p>GitHub sign-in and tokens can only be changed on the NerdGram machine.</p>
      {docker ? <DockerSignInHere /> : null}
      <ol className="sync-steps">
        <li>
          Create a GitHub OAuth app. Open{" "}
          <DocsLink href="https://github.com/settings/developers">GitHub Developer settings</DocsLink>.
          Turn on Device flow, uncheck <strong>Expire user access tokens</strong>, and copy the Client ID.
          No client secret is needed.
        </li>
        <li>
          <code>{login}</code>, then enter the printed code at{" "}
          <DocsLink href="https://github.com/login/device">github.com/login/device</DocsLink>.
        </li>
        <li>
          <code>{connect}</code>. The repository is private by default. Add <code>--public</code> to make
          it public. Add <code>--confirm-non-empty</code> only when that repository already has commits.
          For a repository of an organization or a teammate, use <code>{connectShared}</code>.
        </li>
        <li>
          <code>{status}</code>
        </li>
      </ol>
      <p>
        For another Git server, such as GitLab or Gitea, run <code>{server}</code> instead. It asks for an access
        token. Then select <strong>Start syncing</strong> here.
      </p>
      <p>
        Disconnect deletes the saved token, so that button is not shown here. <code>{disconnect}</code>
      </p>
      {docker ? (
        <p>
          This container cannot tell your browser from a browser on the LAN. Sign-in and the client ID
          stay inside the container. The device code is printed once, in that terminal. After you are
          signed in, <strong>Create repository and sync</strong> can create the first private repository,
          or reconnect the repository already configured, without changing its visibility. A different
          repository, or a public one, uses <code>{connectPublic}</code>.
        </p>
      ) : (
        <p>
          After you are signed in, <strong>Create repository and sync</strong> can create the first
          private repository, or reconnect the repository already configured, without changing its
          visibility. A different repository, or a public one, uses <code>{connectPublic}</code>.
        </p>
      )}
      <p>
        <DocsLink href={docs}>Setup guide</DocsLink>
      </p>
    </div>
  );
}

function authorText(author: { name: string; email: string }): string {
  return `${author.name} <${author.email}>`;
}

function formatWhen(iso: string | null): string {
  if (!iso) return "Not yet";
  return formatDateTime(iso);
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Git sync failed";
}

export function SettingsPage() {
  useDateTimeFormat();
  usePageTitle(pageTitle("Settings"));
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [includeDocuments, setIncludeDocuments] = useState(true);
  const [clientId, setClientId] = useState("");
  const [repoName, setRepoName] = useState("nerdgram-diagrams");
  const [isPrivate, setIsPrivate] = useState(true);
  const [confirmNonEmpty, setConfirmNonEmpty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [where, setWhere] = useState<"github" | "git">("github");
  const [docker, setDocker] = useState(false);
  const [localPeer, setLocalPeer] = useState<boolean | null>(null);
  // Git sync has its own answer, because a container published on 127.0.0.1 can allow it.
  const [syncLocal, setSyncLocal] = useState<boolean | null>(null);

  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  const refresh = async () => {
    try {
      const next = await api.syncStatus();
      setStatus(next);
      setClientId((current) => current || next.clientId || "");
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const location = useLocation();

  useEffect(() => {
    void api
      .version()
      .then((version) => {
        setDocker(version.installKind === "docker");
        setLocalPeer(version.isLocalPeer === true);
        setSyncLocal(version.isSyncLocal === true);
      })
      .catch(() => {
        setLocalPeer(false);
        setSyncLocal(false);
      });
    void api.syncStatus().then(
      (next) => {
        setStatus(next);
        setClientId((current) => current || next.clientId || "");
      },
      (err: unknown) => setError(messageOf(err)),
    );
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (status) publishSyncStatus(status);
  }, [status]);

  const hash = location.hash;
  const hasConflicts = (status?.conflicts.length ?? 0) > 0;
  const canFinish = status !== null && Boolean(status.tokenSource) && !status.enabled;
  const linked =
    hash === `#${SYNC_CONFLICTS_ID}` && hasConflicts ? SYNC_CONFLICTS_ID : hash === `#${SYNC_FINISH_ID}` && canFinish ? SYNC_FINISH_ID : null;
  // These cards appear after the first status arrives, so the browser cannot scroll to them itself.
  useEffect(() => {
    if (!linked) return;
    const section = document.getElementById(linked);
    section?.scrollIntoView?.({ block: "start" });
    section?.focus({ preventScroll: true });
  }, [linked, location.key]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === "repo_not_empty") {
        setConfirmNonEmpty(false);
        setError(
          "This repository already has files. Check the box to combine them with the ones on this computer. Nothing is deleted or force-pushed.",
        );
      } else {
        setError(messageOf(err));
      }
      await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const place = status?.place ?? "GitHub";
  const onServer = status?.provider === "git";
  /** Not connected yet, so either kind of server can still be chosen here. */
  const choosing = status !== null && syncLocal === true && !status.enabled && !onServer && !status.device;

  // A name with an owner is a repository that exists already. It is never created.
  const usesExisting = repoName.includes("/") || (syncLocal === false && Boolean(status?.repo?.name));
  const startSync = async (input: Parameters<typeof api.connectGithub>[0]) => {
    const next = await api.connectGithub(input);
    const there = next.place ?? place;
    setNotice(
      next.conflicts.length > 0
        ? `Git sync is on. Some files differ from the ones on ${there}. Choose which copy to keep.`
        : next.error
          ? "Git sync is on, but the first sync did not finish."
          : `Git sync is on. This computer and ${there} match.`,
    );
    setConfirmNonEmpty(false);
  };

  const chooseDocuments = async (include: boolean) => {
    if (include) {
      const isPublic = status?.repo?.private === false;
      const accepted = await confirmChoice({
        title: `Send tool documents to ${place}?`,
        message: (
          <>
            Your cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans
            will be copied to <strong>{status?.repo ? syncRepoName(status.repo) : "the repository"}</strong>. {SYNC_DOCUMENTS_NOTE}{" "}
            {isPublic
              ? onServer
                ? SERVER_PUBLIC
                : "This repository is public, so anyone can read them."
              : onServer
                ? ""
                : "The repository is private."}
          </>
        ),
        confirmLabel: "Include them",
      });
      if (!accepted) return;
    }
    await run(async () => {
      const next = await api.setSyncDocuments(include);
      setNotice(
        !include
          ? `Tool documents are not synced. Copies already on ${place} were left as they are.`
          : next.conflicts.length > 0
            ? `Some documents differ from the ones on ${place}. Choose which copy to keep.`
            : next.error
              ? next.error.message
              : "Tool documents are synced now.",
      );
    });
  };

  const chooseAutoPull = (on: boolean) =>
    run(async () => {
      const next = await api.setAutoPull(on);
      setNotice(
        !on
          ? `Automatic pull is off. Select Pull to bring in changes from ${place}.`
          : next.conflicts.length > 0
            ? "Automatic pull is on, and paused until you choose which copies to keep."
            : next.error
              ? `Automatic pull is on. ${next.error.message}`
              : "Automatic pull is on.",
      );
    });

  const chooseOpenWarnings = (on: boolean) =>
    run(async () => {
      await api.setOpenWarnings(on);
      setNotice(
        on
          ? "Open file warnings are on. Each teammate turns this on in their own NerdGram."
          : "Open file warnings are off. Your teammates no longer see which files you have open.",
      );
    });

  const resolve = (path: string, choice: "local" | "both" | "remote") =>
    run(async () => {
      const next = await api.resolveGithub([{ path, choice }]);
      if (next && next.conflicts.length === 0 && !next.error) {
        setNotice(next.autoPull ? "Every conflict is settled. Automatic pull is running again." : "Every conflict is settled. Git sync is running again.");
      }
    });

  const sidebar = useSidebarWidth();
  const docs = status?.docsUrl || status?.error?.docsUrl || DOCS;
  const idleSeconds = Math.round((status?.idleMs ?? 20_000) / 1000);
  const needsConfirm = error?.includes("already has files") || confirmNonEmpty;
  const syncCopy = status ? githubSyncStatusCopy(status) : null;

  return (
    <SettingsCardsProvider ids={SETTINGS_CARD_IDS} initialHash={hash} linkKey={location.key}>
    <WorkspaceShell docs="settings" width={sidebar} sidebar={<WorkspaceSidebar />}>
    <div className="reference-layout settings-screen">
      <header className="reference-top">
        <div className="reference-top-left">
          <h1>Settings</h1>
        </div>
        <HeaderActions className="reference-top-actions header-actions" docs="settings" backToDashboard />
      </header>
      <p className="page-intro">
        How NerdGram looks, where your files are kept and copied, who can connect, and this app itself. Select a card to open it.
      </p>
      <SettingsAnchorBar />

      <main className="sync-page">
        <SettingsGroup id="look">
        <SettingsColumns>
        <AppearanceSettings />
        <DateTimeFormatSettings />
        <StylePresetsSettings />
        </SettingsColumns>
        </SettingsGroup>
        <SettingsGroup id="files">
        <SettingsColumns>
        <DataFolderSettings />
        <DiagramFolderSettings githubSync={status?.enabled === true} />
        </SettingsColumns>
        <BackupSettings localPeer={localPeer} docker={docker} />
        <SettingsCard id="github-sync" title="Git sync" summary={syncCopy?.label ?? "Optional copy of the library in a private repository."} badge={status?.enabled && status.network ? "Open to a network" : null}>
          {status?.enabled && status.network ? <SyncNetworkNotice access={status.network} place={place} docker={docker} /> : null}
          <p>
            Git sync keeps a copy of your library in a repository you own, on GitHub or on another Git
            server. You keep editing the files on this computer.
          </p>
          <ul className="sync-steps">
            <li>Edits are sent after {idleSeconds} seconds without a change. A rename, move, or delete is sent right away.</li>
            <li>
              Changes made on {status?.enabled ? place : "the server"} come in{" "}
              {status?.enabled && status.autoPull ? (
                "about once a minute."
              ) : (
                <>
                  when you select <strong>Pull</strong>, or on their own with <strong>Pull automatically</strong>.
                </>
              )}
            </li>
            <li>Bookmarks, Trash, history, and the sign-in token are never uploaded.</li>
          </ul>
          {syncLocal === false ? <RemoteSyncSteps docker={docker} docs={docs} other={onServer} /> : null}
          {syncCopy && syncCopy.state !== "setup" ? (
            <p className="sync-status" data-state={syncCopy.state} data-testid="github-sync-status">
              <span className="sync-status-label">{syncCopy.label}</span>
              {syncCopy.detail ? <span>{syncCopy.detail}</span> : null}
            </p>
          ) : syncCopy?.detail ? (
            <p data-testid="github-sync-status">{syncCopy.detail}</p>
          ) : null}
          {choosing ? (
            <fieldset className="appearance-choices sync-where">
              <legend>Where to keep the copy</legend>
              {(
                [
                  ["github", "GitHub"],
                  ["git", "Another Git server"],
                ] as const
              ).map(([id, label]) => (
                <label key={id} className="sync-check">
                  <input type="radio" name="sync-where" checked={where === id} onChange={() => setWhere(id)} />
                  {label}
                </label>
              ))}
            </fieldset>
          ) : null}
          {choosing && where === "git" ? <GitServerForm busy={busy} run={run} /> : null}
          {onServer || (choosing && where === "git") ? null : status?.clientId ? (
            <p>
              Saved client ID: <code>{status.clientId}</code>. This is not a secret.
              {status.clientIdSource === "env"
                ? " It comes from NERDGRAM_GITHUB_CLIENT_ID."
                : " No client secret is needed."}
            </p>
          ) : (
            <p>No client secret is needed. NerdGram does not ship one, and this page does not ask for one.</p>
          )}
          {syncLocal === true && where === "github" && !onServer && !status?.tokenSource && !status?.device ? (
            <>
              <ol className="sync-steps">
                <li>
                  Create an OAuth app. Use{" "}
                  <DocsLink href="https://github.com/settings/applications/new">GitHub's new OAuth app page</DocsLink>.
                  Homepage URL and callback URL can both be <code>http://127.0.0.1:8787</code>.
                </li>
                <li>Turn on Device Flow.</li>
                <li>
                  Uncheck <strong>Expire user access tokens</strong>. GitHub turns this on for a new app.
                  Leave it unchecked so the sign-in does not expire after about 8 hours. If you leave it
                  on, NerdGram refreshes a Device Flow sign-in. If it cannot refresh, connect again.
                </li>
                <li>Paste the Client ID below.</li>
              </ol>
              <p>
                <DocsLink href={docs}>Full setup steps</DocsLink>
              </p>
              <label htmlFor="github-client-id">Client ID</label>
              <input
                id="github-client-id"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste the Client ID from your OAuth app"
              />
              <p>Leave the box empty and save to clear a client ID stored in the library.</p>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy || (clientId.trim().length > 0 && clientId.trim().length < 8)}
                  onClick={() =>
                    void run(async () => {
                      const trimmed = clientId.trim();
                      const next = await api.saveGithubClientId(trimmed);
                      setClientId(trimmed);
                      setNotice(
                        trimmed
                          ? "Client ID saved in the library."
                          : next.clientIdSource === "env"
                            ? "The saved client ID was cleared. NERDGRAM_GITHUB_CLIENT_ID is still set."
                            : "Client ID cleared.",
                      );
                    })
                  }
                >
                  Save client ID
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || clientId.trim().length < 8}
                  onClick={() =>
                    void run(async () => {
                      await api.saveGithubClientId(clientId.trim());
                      await api.startGithubDevice();
                    })
                  }
                >
                  Connect to GitHub
                </button>
              </div>
            </>
          ) : null}
        </SettingsCard>

        {error ? <div className="error-banner">{error}</div> : null}
        {notice ? <div className="status-banner">{notice}</div> : null}

        {status?.device && syncLocal === true ? (
          <section className="sync-card">
            <h3>Confirm on {place}</h3>
            <p>
              Open <DocsLink href={status.device.verificationUri}>{status.device.verificationUri}</DocsLink> and
              enter this code. NerdGram never sends the code to the page as a token.
            </p>
            <p className="sync-code">{status.device.userCode}</p>
          </section>
        ) : null}

        {status?.server && !status.enabled ? (
          <ServerStart
            status={status}
            server={status.server}
            local={syncLocal === true}
            busy={busy}
            includeDocuments={includeDocuments}
            setIncludeDocuments={setIncludeDocuments}
            needsConfirm={needsConfirm}
            confirmNonEmpty={confirmNonEmpty}
            setConfirmNonEmpty={setConfirmNonEmpty}
            onStart={() => void run(() => startSync({ confirmNonEmpty, documents: includeDocuments }))}
            onStartOver={() => void run(async () => void (await api.disableGithub(true)))}
          />
        ) : null}

        {status?.tokenSource && !status.enabled && !onServer && !(choosing && where === "git") ? (
          <section className="sync-card" id={SYNC_FINISH_ID} tabIndex={-1} aria-labelledby="sync-finish-heading">
            <h3 id="sync-finish-heading">Choose the repository</h3>
            <p>
              {status.login ? `Signed in as ${status.login}. ` : ""}
              {status.tokenSource === "env"
                ? "The access token comes from NERDGRAM_GITHUB_TOKEN and is not written to disk."
                : "The access token is stored in the library and is not shown here."}
              {status.commitAuthor ? ` Commits will carry ${authorText(status.commitAuthor)}.` : ""}
            </p>
            {syncLocal === false && status.repo?.name ? null : <SyncShareCallout />}
            <label htmlFor="github-repo-name">Repository name</label>
            <input
              id="github-repo-name"
              value={syncLocal === false && status.repo?.name ? syncRepoName(status.repo) : repoName}
              aria-describedby="github-repo-help"
              onChange={(event) => setRepoName(event.target.value)}
              spellCheck={false}
              disabled={syncLocal === false && Boolean(status.repo?.name)}
            />
            <p id="github-repo-help">
              {usesExisting ? (
                "A repository that already exists. NerdGram does not create it, and your GitHub account needs write access."
              ) : (
                <>
                  A repository in your own account
                  {status.login ? <>: <code>{`${status.login}/${repoName.trim() || "nerdgram-diagrams"}`}</code></> : null}. NerdGram
                  creates it if it is new.
                </>
              )}
            </p>
            <label className="sync-check">
              <input
                type="checkbox"
                checked={syncLocal === false ? true : isPrivate}
                disabled={syncLocal === false}
                onChange={(event) => setIsPrivate(event.target.checked)}
              />
              Private repository
            </label>
            {syncLocal === false ? (
              <p>From another machine this stays private. A different repository is chosen on the NerdGram machine.</p>
            ) : null}
            <label className="sync-check">
              <input
                type="checkbox"
                data-testid="sync-documents-connect"
                checked={includeDocuments}
                onChange={(event) => setIncludeDocuments(event.target.checked)}
              />
              {SYNC_DOCUMENTS_LABEL}
            </label>
            {includeDocuments ? (
              <p>
                {SYNC_DOCUMENTS_NOTE}
                {syncLocal !== false && !isPrivate ? " Anyone can read a public repository." : ""}
              </p>
            ) : null}
            {needsConfirm ? (
              <label className="sync-check">
                <input
                  type="checkbox"
                  checked={confirmNonEmpty}
                  onChange={(event) => setConfirmNonEmpty(event.target.checked)}
                />
                This repository already has files. Combine them with the ones on this computer.
                If both have a different file with the same name, I choose which to keep.
              </label>
            ) : null}
            <div className="modal-actions">
              {syncLocal === true && status.tokenSource === "file" ? (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDisconnectOpen(true)}>
                  Disconnect
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || (needsConfirm && !confirmNonEmpty)}
                onClick={() =>
                  void run(async () => {
                    await startSync({
                      name:
                        syncLocal === false && status.repo?.name
                          ? syncRepoName(status.repo)
                          : repoName.trim() || "nerdgram-diagrams",
                      private: syncLocal === false ? true : isPrivate,
                      confirmNonEmpty,
                      documents: includeDocuments,
                    });
                  })
                }
              >
                {usesExisting ? "Use repository and sync" : "Create repository and sync"}
              </button>
            </div>
          </section>
        ) : null}

        {status?.enabled && status.documents === null ? (
          <section className="sync-card" data-testid="sync-documents-ask">
            <h3>Back up your other documents too?</h3>
            <p>
              Git sync can now copy cable maps, circuit inventories, change runbooks, rack elevations, and IP and
              VLAN plans.{" "}
              {status.documentsLeftOut > 0
                ? `This library has ${status.documentsLeftOut} that ${status.documentsLeftOut === 1 ? "is" : "are"} not backed up. `
                : ""}
              Nothing is sent until you choose.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void chooseDocuments(false)}>
                Leave them out
              </button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void chooseDocuments(true)}>
                Include them
              </button>
            </div>
          </section>
        ) : null}

        {status?.enabled ? (
          <section className="sync-card">
            <h3>Status</h3>
            <dl className="sync-grid">
              <div>
                <dt>Account</dt>
                <dd>{status.login ?? "Connected"}</dd>
              </div>
              <div>
                <dt>Repository</dt>
                <dd>
                  {status.repo ? (
                    <DocsLink href={status.repo.htmlUrl}>{onServer ? status.repo.htmlUrl : syncRepoName(status.repo)}</DocsLink>
                  ) : (
                    "Not set"
                  )}
                </dd>
              </div>
              {status.server ? (
                <div>
                  <dt>Branch</dt>
                  <dd>{status.server.branch}</dd>
                </div>
              ) : null}
              {status.commitAuthor ? (
                <div>
                  <dt>Commits as</dt>
                  <dd>{authorText(status.commitAuthor)}</dd>
                </div>
              ) : null}
              <div>
                <dt>Last sync</dt>
                <dd>{formatWhen(status.lastSyncAt)}</dd>
              </div>
              <div>
                <dt>Waiting to send</dt>
                <dd>{status.pending ? "Yes" : "No"}</dd>
              </div>
            </dl>
            {status.repo && !onServer ? <SyncShareCallout repo={status.repo} /> : null}
            {status.documents !== null ? (
              <label className="sync-check">
                <input
                  type="checkbox"
                  data-testid="sync-documents"
                  checked={status.documents}
                  disabled={busy}
                  onChange={(event) => void chooseDocuments(event.target.checked)}
                />
                {SYNC_DOCUMENTS_LABEL}
              </label>
            ) : null}
            <div className="sync-auto-pull">
              <ToggleSwitch
                checked={status.autoPull === true}
                disabled={busy}
                testId="sync-auto-pull"
                describedBy="sync-auto-pull-help"
                onChange={(next) => void chooseAutoPull(next)}
              >
                Pull automatically
              </ToggleSwitch>
              <p id="sync-auto-pull-help">
                Brings in changes from {place} about once a minute. It pauses while a conflict is open, and
                waits while a changed file is open in an editor.
              </p>
            </div>
            {status.autoPull ? (
              <div className="sync-auto-pull">
                <ToggleSwitch
                  checked={status.openWarnings === true}
                  disabled={busy}
                  testId="sync-open-warnings"
                  describedBy="sync-open-warnings-help"
                  onChange={(next) => void chooseOpenWarnings(next)}
                >
                  Warn when a teammate has a file open
                </ToggleSwitch>
                <p id="sync-open-warnings-help">
                  Works between people who both turn this on. Anyone who can read the repository can see your
                  name and which files you have open. It is a warning, not a lock.
                </p>
                {status.openWarnings && status.openElsewhere?.refused ? (
                  <p data-testid="sync-open-refused">
                    {place} did not accept the note that lists your open files, so your teammates are not
                    warned. Git sync itself is not affected.
                  </p>
                ) : null}
              </div>
            ) : null}
            {status.server && syncLocal === true ? (
              <CommitAuthorForm
                server={status.server}
                busy={busy}
                onSave={(input) =>
                  void run(async () => {
                    await api.setCommitAuthor(input);
                    setNotice("Saved. New commits carry this name and email. Earlier ones are not changed.");
                  })
                }
              />
            ) : null}
            {status.waiting?.length ? <p data-testid="sync-waiting">{syncWaitingText(status.waiting, place)}</p> : null}
            {!status.autoPull && (status.behind > 0 || status.error?.code === "not_fast_forward") ? (
              <p>
                {place} has changes that are not on this computer yet. Select <strong>Pull</strong> to
                bring them in. NerdGram never force-pushes.
              </p>
            ) : null}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const next = await api.syncNow();
                    if (next.error) setError(next.error.message);
                    else setNotice(next.waiting?.length ? syncWaitingText(next.waiting, place) : "Sync finished.");
                  })
                }
              >
                Sync now
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const next = await api.pullGithub();
                    setNotice(
                      next.conflicts.length > 0
                        ? `Changes on ${place} overlap local edits. Choose which copy to keep.`
                        : next.error
                          ? next.error.message
                          : next.waiting?.length
                            ? syncWaitingText(next.waiting, place)
                            : `This computer and ${place} match.`,
                    );
                  })
                }
              >
                Pull
              </button>
              {syncLocal === true ? (
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setDisconnectOpen(true)}>
                Disconnect
              </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {status && status.conflicts.length > 0 ? (
          <section className="sync-card" id={SYNC_CONFLICTS_ID} tabIndex={-1} aria-labelledby="sync-conflicts-heading">
            <h3 id="sync-conflicts-heading">Conflicts</h3>
            <p>{status.autoPull ? "Automatic pull is paused, and starts again after the last choice. " : ""}Nothing is overwritten until you choose. An open editor is left as it is.</p>
            {status.conflicts.map((conflict) => (
              <article key={conflict.path} className="sync-conflict">
                <h4>{conflict.path}</h4>
                <p>
                  {syncConflictText(conflict, place)}
                </p>
                <div className="compare-grid">
                  <div>
                    <strong>On this computer</strong>
                    <pre>{conflict.localPreview ?? "Deleted locally"}</pre>
                  </div>
                  <div>
                    <strong>On {place}</strong>
                    <pre>{conflict.remotePreview ?? `Deleted on ${place}`}</pre>
                  </div>
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() =>
                      void resolve(conflict.path, "local")
                    }
                  >
                    Keep local
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy || conflict.remotePreview == null || conflict.reason === "damaged"}
                    onClick={() =>
                      void resolve(conflict.path, "both")
                    }
                  >
                    Keep both
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || conflict.locked}
                    onClick={() =>
                      void resolve(conflict.path, "remote")
                    }
                  >
                    Use {onServer ? "server" : "GitHub"} copy
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : null}
        </SettingsGroup>
        <SettingsGroup id="network">
        <SettingsColumns>
        <HostSettings />
        <HttpsSettings />
        <TrustedServersSettings />
        <TokenSettings />
        </SettingsColumns>
        </SettingsGroup>
        <SettingsGroup id="app">
        <SettingsColumns>
        <InstanceSettings />
        <LintSettings />
        <BookmarkManager />
        <ShortcutSettings />
        <SettingsCard id="app-updates" title="App updates" summary="Checks GitHub for a newer stable release.">
          <p>
            Version checks are separate from Git sync. The sync token is not used. The server
            asks the public GitHub releases API whether a newer stable version of NerdGram exists.
          </p>
          <UpdateSettingsFields />
        </SettingsCard>
        </SettingsColumns>
        </SettingsGroup>
      </main>

      {disconnectOpen ? (
        <Modal
          title="Disconnect Git sync?"
          confirmLabel="Disconnect"
          onClose={() => setDisconnectOpen(false)}
          onConfirm={() => {
            setDisconnectOpen(false);
            void run(async () => {
              const result = await api.disableGithub(true);
              const revoke = result.grantRevoked
                ? " The GitHub grant was revoked."
                : result.revokeUrl
                  ? ` Revoke the app any time at ${result.revokeUrl}.`
                  : "";
              setNotice(
                `Disconnected. The local mirror and saved authorization on this computer were removed. ${onServer ? `The repository on ${place} was not changed.` : "The GitHub repository is not deleted."} Your files stay in the local folder.${revoke}`,
              );
            });
          }}
        >
          <p>
            NerdGram will delete the local mirror and the saved authorization on this computer.
            {onServer ? `The repository on ${place} is not deleted.` : "The GitHub repository is not deleted."} Your
            files in the local folder stay put.
            {onServer
              ? " To withdraw access, revoke the token or the application on the server."
              : " This does not delete the OAuth app you created."}
          </p>
        </Modal>
      ) : null}
    </div>
    </WorkspaceShell>
    </SettingsCardsProvider>
  );
}
