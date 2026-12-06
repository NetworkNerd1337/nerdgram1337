import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";
import { injectAppearanceBoot } from "./src/lib/appearanceBoot.ts";

const clientRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(clientRoot, "..");

/** A package this client install will bundle. Empty when it cannot be read. */
function bundledPackageVersion(name: string): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(clientRoot, "node_modules", name, "package.json"), "utf8")) as { version?: unknown };
    return typeof pkg.version === "string" ? pkg.version.trim() : "";
  } catch {
    return "";
  }
}

/** Keep Markmap's helper module, and drop the remote script host it names. */
function markmapOffline(): Plugin {
  const real = path.join(clientRoot, "node_modules/markmap-common/dist/index.mjs");
  return {
    name: "markmap-offline",
    enforce: "pre",
    resolveId(id) {
      if (id === "markmap-common") return "\0markmap-common";
      return null;
    },
    load(id) {
      if (id !== "\0markmap-common") return null;
      return readFileSync(real, "utf8")
        .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\//g, "")
        .replace(/https:\/\/unpkg\.com\//g, "")
        .replace(/\bjsdelivr\b/g, "local")
        .replace(/\bunpkg\b/g, "local");
    },
  };
}

export default defineConfig({
  plugins: [
    markmapOffline(),
    react(),
    {
      name: "appearance-boot",
      transformIndexHtml(html) {
        return injectAppearanceBoot(html);
      },
    },
  ],
  server: {
    fs: {
      // The shared front matter parser lives in server/src and is imported by the client.
      allow: [repoRoot],
    },
    // Loopback only. Vite's default is already localhost; set it so a future
    // default cannot listen on every interface.
    host: "localhost",
    port: 5173,
    proxy: {
      "/api": {
        // The API binds 127.0.0.1 by default. Do not use `localhost` here:
        // on some systems that name resolves to ::1 first.
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
  define: {
    __NERDGRAM_MERMAID_VERSION__: JSON.stringify(bundledPackageVersion("mermaid")),
    __NERDGRAM_MARKMAP_LIB_VERSION__: JSON.stringify(bundledPackageVersion("markmap-lib")),
    __NERDGRAM_MARKMAP_VIEW_VERSION__: JSON.stringify(bundledPackageVersion("markmap-view")),
    __NERDGRAM_THREE_VERSION__: JSON.stringify(bundledPackageVersion("three")),
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    fileParallelism: false,
    server: {
      deps: {
        inline: [/markmap-/],
      },
    },
  },
});
