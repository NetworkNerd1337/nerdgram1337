import { safeReadState } from "../dataHealth.js";
import { BRANCH, CONFIG_FILE_NAME, SERVER_CONFIG_FILE_NAME } from "./constants.js";
import { activeProvider, configPath, writePrivateFile, type SyncProvider } from "./layout.js";
import { setPlace } from "./place.js";

/** How NerdGram signs in to a Git server other than GitHub. */
export type ServerSignIn = "token" | "gitlab" | "github-enterprise";

export type SyncConfig = {
  version: 1;
  provider: SyncProvider;
  /** Null for GitHub. */
  signIn: ServerSignIn | null;
  /** The user name sent with the token. Null uses the one the sign-in expects. */
  username: string | null;
  enabled: boolean;
  clientId: string | null;
  login: string | null;
  /** The GitHub account number, for its no-reply address. Null until GitHub has said. */
  accountId: number | null;
  /** The name and email for commits on another Git server. Null uses the default. */
  commitName: string | null;
  commitEmail: string | null;
  owner: string | null;
  repo: string | null;
  private: boolean;
  /** Sync tool documents too. Null when sync was turned on by a release that did not have the choice. */
  documents: boolean | null;
  /** Bring in changes from the server on every sync. Off until someone turns it on. */
  autoPull: boolean;
  /** Tell teammates which files are open here, and warn about theirs. Works only with `autoPull`. */
  openWarnings: boolean;
  htmlUrl: string | null;
  remoteUrl: string | null;
  branch: string;
  lastSyncAt: string | null;
  /** When a pull last changed files here. */
  lastPullAt: string | null;
  lastPushedOid: string | null;
  ahead: number;
  behind: number;
};

export function emptyConfig(provider: SyncProvider = "github"): SyncConfig {
  return {
    version: 1,
    provider,
    signIn: null,
    username: null,
    enabled: false,
    clientId: null,
    login: null,
    accountId: null,
    commitName: null,
    commitEmail: null,
    owner: null,
    repo: null,
    private: true,
    documents: null,
    autoPull: false,
    openWarnings: false,
    htmlUrl: null,
    remoteUrl: null,
    branch: BRANCH,
    lastSyncAt: null,
    lastPullAt: null,
    lastPushedOid: null,
    ahead: 0,
    behind: 0,
  };
}

export async function loadConfig(): Promise<SyncConfig> {
  const provider = activeProvider();
  const loaded = await safeReadState({
    file: configPath(provider),
    name: provider === "git" ? SERVER_CONFIG_FILE_NAME : CONFIG_FILE_NAME,
    fallback: emptyConfig(provider),
    restore: emptyConfig(provider),
    parse: (value, raw) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      if (configContainsSecret(raw)) return null;
      const parsed = value as Partial<SyncConfig>;
      const config = emptyConfig(provider);
      if (provider === "git") {
        config.signIn = parsed.signIn === "gitlab" || parsed.signIn === "github-enterprise" ? parsed.signIn : "token";
        config.username = typeof parsed.username === "string" && parsed.username ? parsed.username : null;
        config.commitName = typeof parsed.commitName === "string" && parsed.commitName ? parsed.commitName : null;
        config.commitEmail = typeof parsed.commitEmail === "string" && parsed.commitEmail ? parsed.commitEmail : null;
      }
      config.enabled = parsed.enabled === true;
      config.clientId = typeof parsed.clientId === "string" ? parsed.clientId : null;
      config.login = typeof parsed.login === "string" ? parsed.login : null;
      config.accountId = Number.isSafeInteger(parsed.accountId) ? (parsed.accountId as number) : null;
      config.owner = typeof parsed.owner === "string" ? parsed.owner : null;
      config.repo = typeof parsed.repo === "string" ? parsed.repo : null;
      config.private = parsed.private !== false;
      config.documents = typeof parsed.documents === "boolean" ? parsed.documents : null;
      config.autoPull = parsed.autoPull === true;
      config.openWarnings = parsed.openWarnings === true;
      config.htmlUrl = typeof parsed.htmlUrl === "string" ? parsed.htmlUrl : null;
      config.remoteUrl = typeof parsed.remoteUrl === "string" ? parsed.remoteUrl : null;
      config.branch = typeof parsed.branch === "string" && parsed.branch ? parsed.branch : BRANCH;
      config.lastSyncAt = typeof parsed.lastSyncAt === "string" ? parsed.lastSyncAt : null;
      config.lastPullAt = typeof parsed.lastPullAt === "string" ? parsed.lastPullAt : null;
      config.lastPushedOid = typeof parsed.lastPushedOid === "string" ? parsed.lastPushedOid : null;
      config.ahead = typeof parsed.ahead === "number" ? parsed.ahead : 0;
      config.behind = typeof parsed.behind === "number" ? parsed.behind : 0;
      return config;
    },
  });
  setPlace(placeOf(loaded));
  return loaded;
}

function placeOf(config: SyncConfig): string {
  if (config.provider !== "git") return "GitHub";
  return serverHost(config.remoteUrl) || "The Git server";
}

/** Host and port of a repository address, or an empty string. */
export function serverHost(remoteUrl: string | null): string {
  try {
    return remoteUrl ? new URL(remoteUrl).host : "";
  } catch {
    return "";
  }
}

export async function saveConfig(config: SyncConfig): Promise<void> {
  const body = `${JSON.stringify({ ...config, schemaVersion: 1 }, null, 2)}\n`;
  if (configContainsSecret(body)) {
    throw new Error("Refusing to store a token in the sync settings");
  }
  await writePrivateFile(configPath(config.provider), body);
  setPlace(placeOf(config));
}

function configContainsSecret(body: string): boolean {
  return (
    /"(token|access_token|refresh_token|accessToken|refreshToken|device_code|client_secret)"\s*:/i.test(body) ||
    /ghp_[A-Za-z0-9]/.test(body) ||
    /gho_[A-Za-z0-9]/.test(body) ||
    /ghu_[A-Za-z0-9]/.test(body) ||
    /ghs_[A-Za-z0-9]/.test(body) ||
    /ghr_[A-Za-z0-9]/.test(body) ||
    /github_pat_[A-Za-z0-9_]/.test(body) ||
    /glpat-[A-Za-z0-9_-]/.test(body)
  );
}

export function clientIdOf(config: SyncConfig): { id: string | null; source: "env" | "config" | null } {
  // The variable is an app on github.com. It means nothing to another server.
  const fromEnv = config.provider === "git" ? "" : process.env.NERDGRAM_GITHUB_CLIENT_ID?.trim();
  if (fromEnv) return { id: fromEnv, source: "env" };
  if (config.clientId) return { id: config.clientId, source: "config" };
  return { id: null, source: null };
}
