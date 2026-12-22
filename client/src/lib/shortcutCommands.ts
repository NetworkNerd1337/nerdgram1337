import { registerCommands } from "./commands";
import { openShortcutDialog } from "./shortcut";

registerCommands([
  {
    id: "app.addShortcut",
    title: "Add shortcut",
    section: "Help",
    keywords: ["desktop", "dock", "home screen", "icon", "install", "app", "browser", "bookmark"],
    order: 205,
    run: openShortcutDialog,
  },
]);
