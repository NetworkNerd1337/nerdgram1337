import { registerCommands } from "./commands";
import { api } from "../api";

const SYNC_CARD = "/settings#github-sync";

/**
 * Git sync actions. No shortcut: F5, Mod-Shift-Enter, Mod-/, Mod-F,
 * Mod-Alt-G, Mod-K, Mod-L, and F11 are already reserved.
 */
registerCommands([
  {
    id: "sync.now",
    title: "Sync now",
    section: "Git sync",
    keywords: ["git", "github", "gitlab", "push", "backup", "diagrams", "documents"],
    order: 10,
    run: async (ctx) => {
      // The Git sync card shows the result: that sync is off, or what went wrong.
      await api.syncNow().catch(() => undefined);
      ctx.navigate(SYNC_CARD);
    },
  },
  {
    id: "sync.status",
    title: "Git sync status",
    section: "Git sync",
    keywords: ["git", "github", "gitlab", "account", "repository", "connect"],
    order: 20,
    run: (ctx) => {
      ctx.navigate(SYNC_CARD);
    },
  },
]);
