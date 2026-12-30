import { useState, type ReactNode } from "react";
import { syncRepoName } from "../lib/githubSyncStatus";
import { DocsLink } from "./DocsLink";
import { Modal } from "./Modal";

type Repo = { owner: string; name: string; htmlUrl: string };
type Who = "Owner" | "Teammate" | "Everyone";

function Step({ who, title, children }: { who: Who; title: string; children: ReactNode }) {
  return (
    <li>
      <div className="sync-share-step-head">
        <h4>{title}</h4>
        <span className="sync-share-who" data-who={who}>{who}</span>
      </div>
      {children}
    </li>
  );
}

/** Two installs, one repository. Colors come from the theme. */
function Overview({ repo }: { repo: Repo | null }) {
  const laptop = <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 5h14v10H5zM2 19h20l-3-4H5z" /></svg>;
  const arrows = <svg className="sync-share-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4" /></svg>;
  return (
    <div className="sync-share-map" role="img" aria-label="The owner's NerdGram and the teammate's NerdGram both sync with one GitHub repository.">
      <div>{laptop}<strong>Owner's NerdGram</strong></div>
      {arrows}
      <div className="is-shared">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 18a2 2 0 0 1 2-2h13M9 7h6" /></svg>
        <strong>One GitHub repository</strong>
        {repo ? <code>{syncRepoName(repo)}</code> : null}
      </div>
      {arrows}
      <div>{laptop}<strong>Teammate's NerdGram</strong></div>
    </div>
  );
}

function SyncShareGuide({ repo, onClose }: { repo: Repo | null; onClose: () => void }) {
  return (
    <Modal title="Share a repository" className="https-guide" confirmLabel="Done" showCancel={false} onClose={onClose} onConfirm={onClose}>
      <p>
        Each person keeps their own NerdGram and their own GitHub account. GitHub decides who can open the repository, so
        the owner lets each teammate in there first.
      </p>
      <Overview repo={repo} />
      <ol className="https-steps">
        <Step who="Owner" title="Create the repository">
          {repo ? (
            <p>Done. This NerdGram is connected to <code>{syncRepoName(repo)}</code>.</p>
          ) : (
            <p>In Settings, Git sync, sign in and enter a name for it. Select <strong>Create repository and sync</strong>.</p>
          )}
        </Step>
        <Step who="Owner" title="Invite the teammate on GitHub">
          <p>
            On the repository's page, open <strong>Settings</strong>, <strong>Collaborators</strong>, then{" "}
            <strong>Add people</strong>. Enter the teammate's GitHub username. Until then a private repository is hidden from them.
          </p>
          {repo ? <p><DocsLink href={`${repo.htmlUrl}/settings/access`}>Open the collaborator settings on GitHub</DocsLink></p> : null}
        </Step>
        <Step who="Teammate" title="Accept the invitation">
          <p>Sign in to GitHub with the account that was invited, and accept. GitHub sends the link by email.</p>
          {repo ? <p><DocsLink href={`${repo.htmlUrl}/invitations`}>The teammate's invitation page</DocsLink></p> : null}
        </Step>
        <Step who="Teammate" title="Connect with the owner in the name">
          <p>
            In their own NerdGram, sign in with that same account. The owner's Client ID works there too. Under{" "}
            <strong>Repository name</strong>, enter both parts:
          </p>
          <p className="sync-share-name">
            <code><span>{repo?.owner || "owner"}</span>/<span>{repo?.name ?? "repository"}</span></code>
          </p>
          <p>
            Select <strong>Use repository and sync</strong>. If it says that the repository already has files, check the box to
            combine them.
          </p>
          <p className="sync-share-warning">
            <strong>Without the owner, nothing is shared.</strong> A name alone makes a separate repository in the teammate's own account.
          </p>
        </Step>
        <Step who="Everyone" title="Turn on Pull automatically">
          <p>It is under <strong>Status</strong> once you are connected. Each other's changes then come in about once a minute.</p>
        </Step>
      </ol>
      <p className="https-help">
        <strong>Connected to the wrong repository?</strong> Select <strong>Disconnect</strong>, then connect again with the full
        name. Your files stay on this computer, and the other repository is not deleted.
      </p>
      <p className="https-help">
        <strong>Is the owner an organization?</strong> It gives each person the <strong>Write</strong> role, and may have to approve the
        OAuth app. <DocsLink href="/docs/docs/github-sync.md#share-a-repository-with-a-team">Share a repository with a team</DocsLink>
      </p>
    </Modal>
  );
}

/** Says what sharing needs, and opens the steps. With `repo`, this NerdGram is already connected to it. */
export function SyncShareCallout({ repo = null }: { repo?: Repo | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sync-share" role="note" aria-label="Sharing a repository">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.1.8 3.5 2.7 3.5 5.4" />
      </svg>
      <div>
        <strong>{repo ? "Working with a teammate?" : "Joining a teammate's repository?"}</strong>
        {repo ? (
          <p>The owner invites them on GitHub. Then they connect with the full name, <code>{syncRepoName(repo)}</code>.</p>
        ) : (
          <p>
            Put the owner in front of the name: <code>owner/repository</code>. The owner has to invite your GitHub account
            first, and you have to accept.
          </p>
        )}
      </div>
      <button type="button" className="btn btn-ghost" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        How to share
      </button>
      {open ? <SyncShareGuide repo={repo} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
