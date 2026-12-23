import { useEffect, useRef, useState } from "react";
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
import { InstanceSettings } from "../components/InstanceSettings";
import { BookmarkManager } from "../components/BookmarkManager";
import { LintSettings } from "../components/LintSettings";
import { TokenSettings } from "../components/TokenSettings";
import { UpdateSettingsFields } from "../components/UpdateHost";
import { DocsLink } from "../components/DocsLink";
import { ShortcutSettings } from "../components/ShortcutHost";
import { SettingsCard, SettingsCardsProvider } from "../components/SettingsCard";
import { useSettingsCards } from "../lib/settingsCardModel";
import { BackupSettings } from "../components/BackupSettings";
import { SettingsColumns } from "../components/SettingsColumns";
import type { SyncStatus } from "../types";
import { confirmChoice } from "../lib/confirmChoice";
import { SYNC_DOCUMENTS_LABEL, SYNC_DOCUMENTS_NOTE, githubSyncStatusCopy, syncConflictText } from "../lib/githubSyncStatus";
import { formatDateTime } from "../lib/formatTime";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";

const DOCS = "/docs/docs/github-sync.md";

const SETTINGS_LINKS = [
  ["data-folder", "Data", "Data folder"],
  ["appearance", "Look", "Appearance"],
  ["date-time", "Dates", "Date and time"],
  ["style-presets", "Presets", "Style presets"],
  ["host", "Host", "Host"],
  ["diagram-folder", "Folder", "Diagram folder"],
  ["instance", "Name", "Instance name"],
  ["tokens", "Tokens", "Automation tokens"],
  ["diagram-checks", "Checks", "Diagram checks"],
  ["bookmarks", "Bookmarks", "Bookmarks"],
  ["shortcut", "Shortcut", "Shortcut"],
  ["app-updates", "Updates", "App updates"],
  ["backups", "Backups", "Backups"],
  ["github-sync", "Sync", "GitHub sync"],
] as const;

function syncCli(docker: boolean, args: string): string {
  const command = `nerdgram ${args}`;
  return docker ? `docker exec nerdgram1337 ${command}` : command;
}

function SettingsAnchorBar() {
  const cards = useSettingsCards();
  const ids = SETTINGS_LINKS.map(([id]) => id);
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
        <button type="button" className="tree-fold-button" onClick={() => cards?.setAll(ids, true)}>
          Expand all
        </button>
        <button type="button" className="tree-fold-button" onClick={() => cards?.setAll(ids, false)}>
          Collapse all
        </button>
      </div>
      <div className="settings-nav-links" ref={strip}>
        {SETTINGS_LINKS.map(([id, label, title]) => (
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
    </nav>
  );
}

function RemoteSyncSteps({ docker, docs }: { docker: boolean; docs: string }) {
  const login = syncCli(docker, "sync login --client-id <Client ID>");
  const connect = syncCli(docker, "sync connect --name <repo>");
  const status = syncCli(docker, "sync status");
  const disconnect = syncCli(docker, "sync disconnect");
  const connectPublic = syncCli(docker, "sync connect --name <repo> --public");
  return (
    <div data-testid={docker ? "docker-sync-note" : "remote-sync-note"}>
      <p>GitHub sign-in and tokens can only be changed on the NerdGram machine.</p>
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
        </li>
        <li>
          <code>{status}</code>
        </li>
      </ol>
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

function formatWhen(iso: string | null): string {
  if (!iso) return "Not yet";
  return formatDateTime(iso);
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "GitHub sync failed";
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
  const [docker, setDocker] = useState(false);
  const [localPeer, setLocalPeer] = useState<boolean | null>(null);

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
      })
      .catch(() => setLocalPeer(false));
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

  const hash = location.hash;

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

  const chooseDocuments = async (include: boolean) => {
    if (include) {
      const isPublic = status?.repo?.private === false;
      const accepted = await confirmChoice({
        title: "Send tool documents to GitHub?",
        message: (
          <>
            Your cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans
            will be copied to <strong>{status?.repo ? `${status.repo.owner}/${status.repo.name}` : "the repository"}</strong>. {SYNC_DOCUMENTS_NOTE}{" "}
            {isPublic ? "This repository is public, so anyone can read them." : "The repository is private."}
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
          ? "Tool documents are not synced. Copies already on GitHub were left as they are."
          : next.conflicts.length > 0
            ? "Some documents differ from the ones on GitHub. Choose which copy to keep."
            : next.error
              ? next.error.message
              : "Tool documents are synced now.",
      );
    });
  };

  const sidebar = useSidebarWidth();
  const docs = status?.docsUrl || status?.error?.docsUrl || DOCS;
  const idleSeconds = Math.round((status?.idleMs ?? 20_000) / 1000);
  const needsConfirm = error?.includes("already has files") || confirmNonEmpty;
  const syncCopy = status ? githubSyncStatusCopy(status) : null;

  return (
    <SettingsCardsProvider ids={SETTINGS_LINKS.map(([id]) => id)} initialHash={hash}>
    <WorkspaceShell docs="settings" width={sidebar} sidebar={<WorkspaceSidebar />}>
    <div className="reference-layout settings-screen">
      <header className="reference-top">
        <div className="reference-top-left">
          <h1>Settings</h1>
        </div>
        <HeaderActions className="reference-top-actions header-actions" docs="settings" backToDashboard />
      </header>
      <p className="page-intro">
        Appearance, date and time format, style presets, the listen host, the diagram folder, the instance name, automation tokens, diagram checks, bookmarks, a desktop or Home Screen shortcut, app updates, backups, and GitHub sync.
      </p>
      <SettingsAnchorBar />

      <main className="sync-page">
        <SettingsColumns>
        <DataFolderSettings />
        <AppearanceSettings />
        <DateTimeFormatSettings />
        <StylePresetsSettings />
        <HostSettings />
        <DiagramFolderSettings githubSync={status?.enabled === true} />
        <InstanceSettings />
        <TokenSettings />
        <LintSettings />
        <BookmarkManager />
        <ShortcutSettings />
        <SettingsCard id="app-updates" title="App updates" summary="Checks GitHub for a newer stable release.">
          <p>
            Version checks are separate from GitHub sync. The sync token is not used. The server
            asks the public GitHub releases API whether a newer stable version of NerdGram exists.
          </p>
          <UpdateSettingsFields />
        </SettingsCard>
        </SettingsColumns>
        <BackupSettings localPeer={localPeer} docker={docker} />
        <SettingsCard id="github-sync" title="GitHub sync" summary={syncCopy?.label ?? "Optional backup of the library to a private repository."}>
          <p>
            GitHub sync keeps a copy of your library in a GitHub repository you own. You keep editing
            the files on this computer.
          </p>
          <ul className="sync-steps">
            <li>Edits are sent after {idleSeconds} seconds without a change. A rename, move, or delete is sent right away.</li>
            <li>Changes made on GitHub come in only when you select <strong>Pull</strong>.</li>
            <li>Bookmarks, Trash, history, and the sign-in token are never uploaded.</li>
          </ul>
          {localPeer === false ? <RemoteSyncSteps docker={docker} docs={docs} /> : null}
          {syncCopy && syncCopy.state !== "setup" ? (
            <p className="sync-status" data-state={syncCopy.state} data-testid="github-sync-status">
              <span className="sync-status-label">{syncCopy.label}</span>
              {syncCopy.detail ? <span>{syncCopy.detail}</span> : null}
            </p>
          ) : syncCopy?.detail ? (
            <p data-testid="github-sync-status">{syncCopy.detail}</p>
          ) : null}
          {status?.clientId ? (
            <p>
              Saved client ID: <code>{status.clientId}</code>. This is not a secret.
              {status.clientIdSource === "env"
                ? " It comes from NERDGRAM_GITHUB_CLIENT_ID."
                : " No client secret is needed."}
            </p>
          ) : (
            <p>No client secret is needed. NerdGram does not ship one, and this page does not ask for one.</p>
          )}
          {localPeer === true && !status?.tokenSource && !status?.device ? (
            <>
              <ol className="sync-steps">
                <li>
                  Create an OAuth app. Use{" "}
                  <a href="https://github.com/settings/applications/new">GitHub's new OAuth app page</a>.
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

        {status?.device && localPeer === true ? (
          <section className="sync-card">
            <h2>Confirm on GitHub</h2>
            <p>
              Open <a href={status.device.verificationUri}>{status.device.verificationUri}</a> and
              enter this code. NerdGram never sends the code to the page as a token.
            </p>
            <p className="sync-code">{status.device.userCode}</p>
          </section>
        ) : null}

        {status?.tokenSource && !status.enabled ? (
          <section className="sync-card">
            <h2>Create the repository</h2>
            <p>
              {status.login ? `Signed in as ${status.login}. ` : ""}
              {status.tokenSource === "env"
                ? "The access token comes from NERDGRAM_GITHUB_TOKEN and is not written to disk."
                : "The access token is stored in the library and is not shown here."}
            </p>
            <label htmlFor="github-repo-name">Repository name</label>
            <input
              id="github-repo-name"
              value={localPeer === false && status.repo?.name ? status.repo.name : repoName}
              onChange={(event) => setRepoName(event.target.value)}
              spellCheck={false}
              disabled={localPeer === false && Boolean(status.repo?.name)}
            />
            <label className="sync-check">
              <input
                type="checkbox"
                checked={localPeer === false ? true : isPrivate}
                disabled={localPeer === false}
                onChange={(event) => setIsPrivate(event.target.checked)}
              />
              Private repository
            </label>
            {localPeer === false ? (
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
                {localPeer !== false && !isPrivate ? " Anyone can read a public repository." : ""}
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
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || (needsConfirm && !confirmNonEmpty)}
                onClick={() =>
                  void run(async () => {
                    const next = await api.connectGithub({
                      name:
                        localPeer === false && status.repo?.name
                          ? status.repo.name
                          : repoName.trim() || "nerdgram-diagrams",
                      private: localPeer === false ? true : isPrivate,
                      confirmNonEmpty,
                      documents: includeDocuments,
                    });
                    setNotice(
                      next.conflicts.length > 0
                        ? "GitHub sync is on. Some files differ from the ones on GitHub. Choose which copy to keep."
                        : next.error
                          ? "GitHub sync is on, but the first sync did not finish."
                          : "GitHub sync is on. This computer and GitHub match.",
                    );
                    setConfirmNonEmpty(false);
                  })
                }
              >
                Create repository and sync
              </button>
            </div>
          </section>
        ) : null}

        {status?.enabled && status.documents === null ? (
          <section className="sync-card" data-testid="sync-documents-ask">
            <h2>Back up your other documents too?</h2>
            <p>
              GitHub sync can now copy cable maps, circuit inventories, change runbooks, rack elevations, and IP and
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
            <h2>Status</h2>
            <dl className="sync-grid">
              <div>
                <dt>Account</dt>
                <dd>{status.login ?? "Connected"}</dd>
              </div>
              <div>
                <dt>Repository</dt>
                <dd>
                  {status.repo ? (
                    <a href={status.repo.htmlUrl}>{status.repo.htmlUrl}</a>
                  ) : (
                    "Not set"
                  )}
                </dd>
              </div>
              <div>
                <dt>Last sync</dt>
                <dd>{formatWhen(status.lastSyncAt)}</dd>
              </div>
              <div>
                <dt>Waiting to send</dt>
                <dd>{status.pending ? "Yes" : "No"}</dd>
              </div>
            </dl>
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
            {status.behind > 0 || status.error?.code === "not_fast_forward" ? (
              <p>
                GitHub has changes that are not on this computer yet. Select <strong>Pull</strong> to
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
                    else setNotice("Sync finished.");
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
                        ? "GitHub changes overlap local edits. Choose which copy to keep."
                        : next.error
                          ? next.error.message
                          : "This computer and GitHub match.",
                    );
                  })
                }
              >
                Pull
              </button>
              {localPeer === true ? (
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setDisconnectOpen(true)}>
                Disconnect
              </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {status && status.conflicts.length > 0 ? (
          <section className="sync-card">
            <h2>Conflicts</h2>
            <p>Nothing is overwritten until you choose. An open editor is left as it is.</p>
            {status.conflicts.map((conflict) => (
              <article key={conflict.path} className="sync-conflict">
                <h3>{conflict.path}</h3>
                <p>
                  {syncConflictText(conflict)}
                </p>
                <div className="compare-grid">
                  <div>
                    <strong>On this computer</strong>
                    <pre>{conflict.localPreview ?? "Deleted locally"}</pre>
                  </div>
                  <div>
                    <strong>On GitHub</strong>
                    <pre>{conflict.remotePreview ?? "Deleted on GitHub"}</pre>
                  </div>
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.resolveGithub([{ path: conflict.path, choice: "local" }]);
                      })
                    }
                  >
                    Keep local
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy || conflict.remotePreview == null || conflict.reason === "damaged"}
                    onClick={() =>
                      void run(async () => {
                        await api.resolveGithub([{ path: conflict.path, choice: "both" }]);
                      })
                    }
                  >
                    Keep both
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || conflict.locked}
                    onClick={() =>
                      void run(async () => {
                        await api.resolveGithub([{ path: conflict.path, choice: "remote" }]);
                      })
                    }
                  >
                    Use GitHub copy
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : null}
      </main>

      {disconnectOpen ? (
        <Modal
          title="Disconnect GitHub sync?"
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
                `Disconnected. The local mirror and saved authorization on this computer were removed. The GitHub repository stays in your account. Your files stay in the local folder.${revoke}`,
              );
            });
          }}
        >
          <p>
            NerdGram will delete the local mirror and the saved authorization on this computer.
            The GitHub repository stays in your account. Your files in the local folder stay
            put. This does not delete the OAuth app you created.
          </p>
        </Modal>
      ) : null}
    </div>
    </WorkspaceShell>
    </SettingsCardsProvider>
  );
}
