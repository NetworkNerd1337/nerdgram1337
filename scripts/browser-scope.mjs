// Which browser acceptance tests a change needs: none, quick, or full.
// Node built-ins only. CI runs it on a pull request's merge commit:
//
//   node scripts/browser-scope.mjs HEAD^1 HEAD
//
// - none: only guides or GitHub settings changed.
// - quick: ordinary app code changed. The tests tagged @quick run.
// - full: a risky area changed, a path this file does not know, or the pull
//   request has the label "full browser tests". Every test runs.
//
// A pull request that prepares a release changes package.json, so it is full.

import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FULL_LABEL = "full browser tests";
/** A source file that this many others import is shared code. */
export const SHARED_BY = 15;

const DOCS = [/\.md$/, /^docs\//, /^screenshots\//, /^LICENSE$/, /^cli\/LICENSE$/, /^\.github\/(?!workflows\/(ci|browser-tests)\.yml$)/];

const RISKY = [
  [/(^|\/)package(-lock)?\.json$/, "packages"],
  [/^scripts\/allowed-dependencies\.json$/, "packages"],
  [/^e2e\//, "the browser tests"],
  [/^scripts\/(browser-scope|check-acceptance)\.mjs$/, "the browser tests"],
  [/^\.github\/workflows\/(ci|browser-tests)\.yml$/, "the browser tests"],
  [/^server\/src\/(security|tokens|listen|listenHost|forbiddenHostPage|app)\.ts$/, "security"],
  [/^server\/src\/https\//, "security"],
  [/^server\/src\/(storage|fsStore|paths|locks|instanceLock|dataDir|dataHealth|history|trash|stateSchema|boot|libraryWrites)\.ts$/, "how files are stored"],
  [/^server\/src\/(sync|backup)\//, "how files are stored"],
  [/^client\/(index\.html|vite\.config\.ts|tsconfig[\w.]*\.json)$/, "code shared by every page"],
  [/^server\/tsconfig\.json$/, "code shared by every page"],
  [/^client\/src\/(App|main)\.tsx$|^client\/src\/(api|types)\.ts$|^client\/src\/(index|fonts)\.css$/, "code shared by every page"],
];

const ORDINARY = [/^client\/(src|public|test|\.oxlintrc\.json)/, /^server\/(src|test|data|vitest\.config\.ts)/, /^cli\//, /^(templates|reference|diagrams|scripts)\//, /^CHANGELOG/, /^\.(gitignore|dockerignore)$/];

/**
 * @param {readonly string[]} files changed paths, from the repository root
 * @param {{ labels?: readonly string[], importers?: ReadonlyMap<string, number> }} [options]
 * @returns {{ scope: "none" | "quick" | "full", reason: string }}
 */
export function browserScope(files, { labels = [], importers = new Map() } = {}) {
  if (labels.includes(FULL_LABEL)) return { scope: "full", reason: `the label "${FULL_LABEL}"` };
  const code = files.filter((file) => !DOCS.some((pattern) => pattern.test(file)));
  for (const file of code) {
    const risk = RISKY.find(([pattern]) => pattern.test(file));
    if (risk) return { scope: "full", reason: `${file} is ${risk[1]}` };
    const count = importers.get(file) ?? 0;
    if (count >= SHARED_BY) return { scope: "full", reason: `${file} is shared by ${count} files` };
    if (!ORDINARY.some((pattern) => pattern.test(file))) return { scope: "full", reason: `${file} is not a known path` };
  }
  if (code.length > 0) return { scope: "quick", reason: `ordinary app code: ${code[0]}${code.length > 1 ? ` and ${code.length - 1} more` : ""}` };
  // No files at all means that the change could not be read, so nothing is skipped.
  return files.length > 0 ? { scope: "none", reason: "only guides or GitHub settings changed" } : { scope: "full", reason: "no changed files were found" };
}

/**
 * How many files import each file under client/src and server/src.
 *
 * @param {string} root
 * @returns {Map<string, number>}
 */
export function countImporters(root) {
  const sources = ["client/src", "server/src"].flatMap((dir) =>
    readdirSync(path.join(root, dir), { recursive: true })
      .map((name) => path.posix.join(dir, String(name).split(path.sep).join("/")))
      .filter((name) => /\.tsx?$/.test(name)),
  );
  const known = new Set(sources);
  const counts = new Map();
  for (const file of sources) {
    const text = readFileSync(path.join(root, file), "utf8");
    const imported = new Set();
    for (const match of text.matchAll(/\b(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
      const base = path.posix.join(path.posix.dirname(file), match[1]).replace(/\.(js|tsx?)$/, "");
      const target = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((name) => known.has(name));
      if (target) imported.add(target);
    }
    for (const target of imported) counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  return counts;
}

const invoked = Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (invoked) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const [from, to] = process.argv.slice(2);
  if (!from || !to) {
    console.error("Usage: node scripts/browser-scope.mjs <from commit> <to commit>");
    process.exit(2);
  }
  // Without rename detection, a moved file counts at its old path and its new one.
  const diff = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", from, to], { cwd: root, encoding: "utf8" });
  const labels = JSON.parse(process.env.PR_LABELS || "[]");
  const { scope, reason } = browserScope(diff.split("\0").filter(Boolean), { labels, importers: countImporters(root) });
  console.log(`Browser tests: ${scope} (${reason})`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `scope=${scope}\n`);
}
