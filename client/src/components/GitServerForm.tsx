import { useId, useState } from "react";
import { ApiError, api, type GitServerInput } from "../api";
import { confirmChoice } from "../lib/confirmChoice";
import type { SyncStatus } from "../types";
import { DocsLink } from "./DocsLink";

const DOCS = "/docs/docs/github-sync.md";

const SIGN_IN: { id: GitServerInput["signIn"]; label: string }[] = [
  { id: "token", label: "Access token" },
  { id: "gitlab", label: "Company sign-in: GitLab" },
  { id: "github-enterprise", label: "Company sign-in: GitHub Enterprise Server" },
];

/** Sign in to a Git server other than github.com. The repository already exists. */
export function GitServerForm({
  busy,
  run,
}: {
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const ids = useId();
  const [url, setUrl] = useState("");
  const [branch, setBranch] = useState("");
  const [signIn, setSignIn] = useState<GitServerInput["signIn"]>("token");
  const [username, setUsername] = useState("");
  const [token, setToken] = useState("");
  const [clientId, setClientId] = useState("");
  const [commitName, setCommitName] = useState("");
  const [commitEmail, setCommitEmail] = useState("");
  const byToken = signIn === "token";

  const send = async (allowHttp: boolean): Promise<SyncStatus | null> => {
    const input: GitServerInput = { url: url.trim(), branch: branch.trim(), signIn, allowHttp };
    if (byToken) {
      input.username = username.trim();
      input.token = token.trim();
    } else {
      input.clientId = clientId.trim();
    }
    if (commitName.trim()) input.commitName = commitName.trim();
    if (commitEmail.trim()) input.commitEmail = commitEmail.trim();
    try {
      return await api.connectGitServer(input);
    } catch (err) {
      if (allowHttp || !(err instanceof ApiError) || err.code !== "insecure_http") throw err;
      const accepted = await confirmChoice({
        title: "Use an unencrypted address?",
        message:
          "This address starts with http://. Your sign-in and your documents would travel unencrypted, so anyone on the network path could read them. Use https:// if the server offers it.",
        confirmLabel: "Use http:// anyway",
        danger: true,
      });
      return accepted ? send(true) : null;
    }
  };

  return (
    <form
      data-testid="git-server-form"
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          if (await send(false)) setToken("");
        });
      }}
    >
      <p>
        Works with a server that offers Git over HTTPS, such as GitLab, Gitea, or GitHub Enterprise Server.
        Create an empty repository there first. <DocsLink href={`${DOCS}#another-git-server`}>Setup steps</DocsLink>
      </p>
      <label htmlFor={`${ids}-url`}>Repository address</label>
      <input
        id={`${ids}-url`}
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        placeholder="https://git.example.com/team/diagrams.git"
        autoComplete="off"
        spellCheck={false}
        required
      />
      <div className="sync-server-fields">
        <div>
          <label htmlFor={`${ids}-sign-in`}>Sign in with</label>
          <select
            id={`${ids}-sign-in`}
            value={signIn}
            onChange={(event) => setSignIn(event.target.value as GitServerInput["signIn"])}
          >
            {SIGN_IN.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-branch`}>Branch (optional)</label>
          <input
            id={`${ids}-branch`}
            value={branch}
            onChange={(event) => setBranch(event.target.value)}
            placeholder="The default branch"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {byToken ? (
          <>
            <div>
              <label htmlFor={`${ids}-username`}>User name (if the server needs one)</label>
              <input
                id={`${ids}-username`}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-token`}>Access token</label>
              <input
                id={`${ids}-token`}
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </>
        ) : null}
      </div>
      {byToken ? (
        <p>The token needs permission to read and write this repository. It is stored on this computer only.</p>
      ) : (
        <>
          <label htmlFor={`${ids}-client`}>Client ID</label>
          <input
            id={`${ids}-client`}
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            placeholder="From the application your company registered"
            autoComplete="off"
            spellCheck={false}
          />
          <p>You approve the sign-in in your browser, with your company account. No client secret is needed.</p>
        </>
      )}
      <CommitAuthorFields name={commitName} setName={setCommitName} email={commitEmail} setEmail={setCommitEmail} />
      <div className="modal-actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !url.trim() || (!byToken && clientId.trim().length < 8)}
        >
          Sign in
        </button>
      </div>
    </form>
  );
}

function CommitAuthorFields({
  name,
  setName,
  email,
  setEmail,
}: {
  name: string;
  setName: (next: string) => void;
  email: string;
  setEmail: (next: string) => void;
}) {
  const ids = useId();
  return (
    <>
      <div className="sync-server-fields">
        <div>
          <label htmlFor={`${ids}-name`}>Commit name (optional)</label>
          <input
            id={`${ids}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="NerdGram1337"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div>
          <label htmlFor={`${ids}-email`}>Commit email (optional)</label>
          <input
            id={`${ids}-email`}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nerdgram@localhost"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </div>
      <p>Commits carry this name and email, so your team can see who made a change. Anyone who can read the repository can see them.</p>
    </>
  );
}

/** Change the commit name and email of a connection that is already on. */
export function CommitAuthorForm({
  server,
  busy,
  onSave,
}: {
  server: NonNullable<SyncStatus["server"]>;
  busy: boolean;
  onSave: (input: { name: string; email: string }) => void;
}) {
  const [name, setName] = useState(server.commitName ?? "");
  const [email, setEmail] = useState(server.commitEmail ?? "");
  const same = name.trim() === (server.commitName ?? "") && email.trim() === (server.commitEmail ?? "");
  return (
    <form
      data-testid="commit-author-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ name: name.trim(), email: email.trim() });
      }}
    >
      <CommitAuthorFields name={name} setName={setName} email={email} setEmail={setEmail} />
      <div className="modal-actions">
        <button type="submit" className="btn btn-ghost" disabled={busy || same}>
          Save commit name
        </button>
      </div>
    </form>
  );
}
