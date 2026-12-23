import { registerCommands } from "./commands";
import { api } from "../api";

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
      await api.syncNow();
      ctx.navigate("/settings");
    },
  },
  {
    id: "sync.status",
    title: "Git sync status",
    section: "Git sync",
    keywords: ["git", "github", "gitlab", "account", "repository", "connect"],
    order: 20,
    run: (ctx) => {
      ctx.navigate("/settings");
    },
  },
]);
