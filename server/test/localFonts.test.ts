import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { isDockerIgnored } from "../src/dockerContext.js";
import { REPO_ROOT } from "../src/paths.js";

const FORBIDDEN = /fonts\.(?:googleapis|gstatic)\.com/;
const HOST = "127.0.0.1:8787";
const FONT_FILES = [
  "client/public/fonts/fraunces/fraunces-latin.woff2",
  "client/public/fonts/fraunces/fraunces-latin-ext.woff2",
  "client/public/fonts/ibm-plex-sans/ibm-plex-sans-latin.woff2",
  "client/public/fonts/ibm-plex-sans/ibm-plex-sans-latin-ext.woff2",
  "client/public/fonts/ibm-plex-mono/ibm-plex-mono-400-latin.woff2",
  "client/public/fonts/ibm-plex-mono/ibm-plex-mono-400-latin-ext.woff2",
  "client/public/fonts/ibm-plex-mono/ibm-plex-mono-500-latin.woff2",
  "client/public/fonts/ibm-plex-mono/ibm-plex-mono-500-latin-ext.woff2",
];

async function walk(dir: string, found: string[]): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, found);
      continue;
    }
    if (!/\.(html|css|ts|tsx|js|mjs|svg|md|json)$/.test(entry.name)) continue;
    const text = await fs.readFile(full, "utf8");
    if (FORBIDDEN.test(text)) found.push(path.relative(REPO_ROOT, full));
  }
}

describe("local fonts", () => {
  it("does not reference Google Fonts in served source, and the files answer 200", async () => {
    const found: string[] = [];
    for (const dir of ["client", "server/src", "templates"]) {
      await walk(path.join(REPO_ROOT, dir), found);
    }
    const dist = path.join(REPO_ROOT, "client", "dist");
    try {
      await walk(dist, found);
    } catch {
      // A clean checkout has no client build yet. The source scan still applies.
    }
    expect(found).toEqual([]);

    const stylesheet = await fs.readFile(path.join(REPO_ROOT, "client/src/fonts.css"), "utf8");
    expect(stylesheet).toContain('font-display: swap');
    expect(stylesheet).toContain('font-family: "Fraunces"');
    expect(stylesheet).toContain('font-weight: 650');
    expect(stylesheet).toContain('font-family: "IBM Plex Sans"');
    expect(stylesheet).toContain("font-weight: 600");
    expect(stylesheet).toContain('font-family: "IBM Plex Mono"');
    expect(stylesheet).not.toMatch(FORBIDDEN);

    for (const relative of FONT_FILES) {
      const bytes = await fs.readFile(path.join(REPO_ROOT, relative));
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
      expect(await fs.readFile(path.join(REPO_ROOT, path.dirname(relative), "OFL.txt"), "utf8")).toContain(
        "SIL OPEN FONT LICENSE",
      );
    }

    const ignore = await fs.readFile(path.join(REPO_ROOT, ".dockerignore"), "utf8");
    const dockerfile = await fs.readFile(path.join(REPO_ROOT, "Dockerfile"), "utf8");
    expect(isDockerIgnored(ignore, FONT_FILES[0]!)).toBe(false);
    expect(dockerfile).toContain("COPY --link --from=build /src/client/dist /app/client/dist");
    const clientPackage = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "client/package.json"), "utf8")) as {
      files?: string[];
    };
    if (clientPackage.files) {
      expect(clientPackage.files.join("\n")).toMatch(/public|fonts/);
    }

    const app = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"] });
    for (const relative of FONT_FILES) {
      const url = `/${relative.slice("client/public/".length)}`;
      const res = await request(app).get(url).set("Host", HOST);
      expect(res.status, url).toBe(200);
      expect(res.headers["content-type"], url).toMatch(/font\/woff2/);
      expect(String(res.headers["content-type"])).not.toMatch(/html/);
    }
  });
});
