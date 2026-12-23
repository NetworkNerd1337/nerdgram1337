import { safeReadState } from "../dataHealth.js";
import { BRANCH } from "./constants.js";
import { configPath, writePrivateFile } from "./layout.js";

export type SyncConfig = {
  version: 1;
  enabled: boolean;
  clientId: string | null;
  login: string | null;
  owner: string | null;
  repo: string | null;
  private: boolean;
  /** Sync tool documents too. Null when sync was turned on by a release that did not have the choice. */
  documents: boolean | null;
  htmlUrl: string | null;
  remoteUrl: string | null;
  branch: string;
  lastSyncAt: string | null;
  lastPushedOid: string | null;
  ahead: number;
  behind: number;
};

export function emptyConfig(): SyncConfig {
  return {
    version: 1,
    enabled: false,
    clientId: null,
    login: null,
    owner: null,
    repo: null,
    private: true,
    documents: null,
    htmlUrl: null,
    remoteUrl: null,
    branch: BRANCH,
    lastSyncAt: null,
    lastPushedOid: null,
    ahead: 0,
    behind: 0,
  };
}

export async function loadConfig(): Promise<SyncConfig> {
  return safeReadState({
    file: configPath(),
    name: "github-sync.json",
    fallback: emptyConfig(),
    restore: emptyConfig(),
    parse: (value, raw) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      if (configContainsSecret(raw)) return null;
      const parsed = value as Partial<SyncConfig>;
      const config = emptyConfig();
      config.enabled = parsed.enabled === true;
      config.clientId = typeof parsed.clientId === "string" ? parsed.clientId : null;
      config.login = typeof parsed.login === "string" ? parsed.login : null;
      config.owner = typeof parsed.owner === "string" ? parsed.owner : null;
      config.repo = typeof parsed.repo === "string" ? parsed.repo : null;
      config.private = parsed.private !== false;
      config.documents = typeof parsed.documents === "boolean" ? parsed.documents : null;
      config.htmlUrl = typeof parsed.htmlUrl === "string" ? parsed.htmlUrl : null;
      config.remoteUrl = typeof parsed.remoteUrl === "string" ? parsed.remoteUrl : null;
      config.branch = typeof parsed.branch === "string" && parsed.branch ? parsed.branch : BRANCH;
      config.lastSyncAt = typeof parsed.lastSyncAt === "string" ? parsed.lastSyncAt : null;
      config.lastPushedOid = typeof parsed.lastPushedOid === "string" ? parsed.lastPushedOid : null;
      config.ahead = typeof parsed.ahead === "number" ? parsed.ahead : 0;
      config.behind = typeof parsed.behind === "number" ? parsed.behind : 0;
      return config;
    },
  });
}

export async function saveConfig(config: SyncConfig): Promise<void> {
  const body = `${JSON.stringify({ ...config, schemaVersion: 1 }, null, 2)}\n`;
  if (configContainsSecret(body)) {
    throw new Error("Refusing to store a token in GitHub sync config");
  }
  await writePrivateFile(configPath(), body);
}

function configContainsSecret(body: string): boolean {
  return (
    /"(token|access_token|refresh_token|accessToken|refreshToken|device_code|client_secret)"\s*:/i.test(body) ||
    /ghp_[A-Za-z0-9]/.test(body) ||
    /gho_[A-Za-z0-9]/.test(body) ||
    /ghu_[A-Za-z0-9]/.test(body) ||
    /ghs_[A-Za-z0-9]/.test(body) ||
    /ghr_[A-Za-z0-9]/.test(body) ||
    /github_pat_[A-Za-z0-9_]/.test(body)
  );
}

export function clientIdOf(config: SyncConfig): { id: string | null; source: "env" | "config" | null } {
  const fromEnv = process.env.NERDGRAM_GITHUB_CLIENT_ID?.trim();
  if (fromEnv) return { id: fromEnv, source: "env" };
  if (config.clientId) return { id: config.clientId, source: "config" };
  return { id: null, source: null };
}
