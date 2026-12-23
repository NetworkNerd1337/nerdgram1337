import type { SyncConflict } from "../types";

export type GithubSyncStatusInput = {
  enabled: boolean;
  login: string | null;
  tokenSource: "env" | "file" | null;
  repo: { owner: string; name: string } | null;
  error: { code?: string; message: string } | null;
  device: unknown | null;
};

export type GithubSyncStatusCopy = {
  state: "attention" | "connected" | "signed-in" | "setup";
  label: string;
  detail: string;
};

const TOOL_DOCUMENTS = "cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans";

/** What the choice to include tool documents covers, in one place for the form, the notice, and the dialog. */
export const SYNC_DOCUMENTS_LABEL = `Include ${TOOL_DOCUMENTS}`;
export const SYNC_DOCUMENTS_NOTE = "They can hold costs, account numbers, serial numbers, and addresses.";

/** One sentence on why a file needs a choice. */
export function syncConflictText(conflict: { reason: SyncConflict["reason"]; locked: boolean }): string {
  if (conflict.locked) return "This file is open in an editor. Close it before using the GitHub copy.";
  switch (conflict.reason) {
    case "remote_deleted":
      return "This file was deleted on GitHub and changed on this computer.";
    case "local_deleted":
      return "This file was deleted on this computer and changed on GitHub.";
    case "documents_missing":
      return "GitHub no longer has any of your tool documents. An older NerdGram release on the same repository removes them. Keep local puts this one back.";
    case "damaged":
      return "The GitHub copy is damaged and cannot be opened.";
    default:
      return "Both copies changed.";
  }
}

/** Plain-language status for the Settings GitHub section. */
export function githubSyncStatusCopy(status: GithubSyncStatusInput): GithubSyncStatusCopy {
  if (status.enabled && status.repo && status.error?.code === "not_fast_forward") {
    return { state: "attention", label: "Changes to pull", detail: status.error.message };
  }
  if (status.enabled && status.repo && status.error?.code === "conflicts") {
    return { state: "attention", label: "Choose which copy to keep", detail: status.error.message };
  }
  if (status.error) {
    const repo = status.repo ? `${status.repo.owner}/${status.repo.name}. ` : "";
    return {
      state: "attention",
      label: "Needs attention",
      detail: `${repo}${status.error.message}`,
    };
  }
  if (status.enabled && status.repo) {
    return {
      state: "connected",
      label: `Connected to ${status.repo.owner}/${status.repo.name}`,
      detail: "",
    };
  }
  if (status.tokenSource) {
    return {
      state: "signed-in",
      label: status.login ? `Signed in as @${status.login}` : "Signed in",
      detail: "",
    };
  }
  return {
    state: "setup",
    label: "Not set up",
    detail: status.device ? "Enter the code on GitHub to finish signing in." : "",
  };
}
