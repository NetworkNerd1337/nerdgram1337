import { httpFail } from "../storage.js";
import type { SyncConfig } from "./configStore.js";

export type CommitAuthor = { name: string; email: string };

/** Used when nothing better is known, so a missing identity never stops a sync. */
export const DEFAULT_AUTHOR: CommitAuthor = { name: "NerdGram1337", email: "nerdgram@localhost" };

/**
 * Who the next commit names. On GitHub it is the signed-in account, with the
 * no-reply address that GitHub links to it. On another server it is only what
 * the person entered, because a sign-in name there can be a token's name.
 */
export function commitAuthor(config: SyncConfig): CommitAuthor {
  if (config.provider === "git") {
    return { name: config.commitName ?? DEFAULT_AUTHOR.name, email: config.commitEmail ?? DEFAULT_AUTHOR.email };
  }
  if (!config.login) return DEFAULT_AUTHOR;
  const email = config.accountId == null ? DEFAULT_AUTHOR.email : `${config.accountId}+${config.login}@users.noreply.github.com`;
  return { name: config.login, email };
}

/** Git ends the name at `<` and the line at a line break, so neither can be in it. Empty means none. */
export function assertCommitName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return null;
  if (name.length > 100 || /[<>\u0000-\u001f\u007f]/.test(name) || looksLikeToken(name)) {
    throw httpFail(400, "That commit name is not valid. Use up to 100 characters, without < or >.", "invalid");
  }
  return name;
}

export function assertCommitEmail(raw: string): string | null {
  const email = raw.trim();
  if (!email) return null;
  if (email.length > 254 || !/^[^\s<>@\u0000-\u001f\u007f]+@[^\s<>@\u0000-\u001f\u007f]+$/.test(email) || looksLikeToken(email)) {
    throw httpFail(400, "That commit email is not valid. Use an address such as casey@example.com.", "invalid");
  }
  return email;
}

/** A token pasted into the wrong box would be public in every commit. */
function looksLikeToken(text: string): boolean {
  return /gh[pousr]_[A-Za-z0-9]|github_pat_|glpat-/.test(text);
}
