import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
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

export default defineConfig({
  plugins: [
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
  build: {
    rolldownOptions: {
      input: {
        main: path.resolve(clientRoot, "index.html"),
        // The server opens this page in its own browser to export a site package.
        siteExport: path.resolve(clientRoot, "site-export.html"),
      },
    },
  },
  define: {
    __NERDGRAM_MERMAID_VERSION__: JSON.stringify(bundledPackageVersion("mermaid")),
    __NERDGRAM_MARKMAP_VERSION__: JSON.stringify(bundledPackageVersion("@markmap/view")),
    __NERDGRAM_THREE_VERSION__: JSON.stringify(bundledPackageVersion("three")),
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    fileParallelism: false,
  },
});
