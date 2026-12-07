import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findChangelogSection, unreleasedProblem } from "./changelog-notes.mjs";
import { currentCodename } from "./codenames.mjs";

export const CLI_PACKAGE_NAME = "nerdgram1337";

export const VERSIONED_PACKAGES = ["package.json", "client/package.json", "server/package.json", "cli/package.json"];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The line that names the GHCR tag for this tree has to be the package version.
 * A previous release mentioned later in the same file is not this check.
 * The image build leaves docs/ out, so a missing file is allowed only there.
 *
 * @param {string | null} releasesMd
 * @param {string} expected
 * @param {{ imageBuild?: boolean }} [options]
 * @returns {string | null}
 */
export function currentTreeTagError(releasesMd, expected, options = {}) {
  if (releasesMd == null) {
    if (options.imageBuild) return null;
    return "docs/releases.md is missing. The GHCR tag for this tree has to match package.json.";
  }
  const tags = [...releasesMd.matchAll(/GHCR also keeps the tag for this tree, `v([^`]+)`/g)].map((match) => match[1]);
  if (tags.length === 0) {
    return "docs/releases.md must say which GHCR tag this tree keeps, as `GHCR also keeps the tag for this tree, `vX.Y.Z``.";
  }
  const stale = tags.filter((tag) => tag !== expected);
  if (stale.length > 0) {
    return `docs/releases.md current-tree GHCR tag must be v${expected}. Found v${stale.join(", v")}.`;
  }
  const images = [
    ...releasesMd.matchAll(/The image for this tree is `ghcr\.io\/networknerd1337\/nerdgram1337:v([^`]+)`/g),
  ].map((match) => match[1]);
  if (images.length === 0) {
    return "docs/releases.md must name the image for this tree, as `ghcr.io/networknerd1337/nerdgram1337:vX.Y.Z`.";
  }
  const staleImage = images.filter((tag) => tag !== expected);
  if (staleImage.length > 0) {
    return `docs/releases.md image for this tree must be :v${expected}. Found :v${staleImage.join(", :v")}.`;
  }
  return null;
}

/**
 * A comma or "and" list that names this code name has to include the current
 * version. An older code name in the same file is left alone.
 *
 * @param {string | null | undefined} markdown
 * @param {string} version
 * @param {string} codename
 * @returns {string | null}
 */
export function staleCodenameListError(markdown, version, codename) {
  if (typeof markdown !== "string" || markdown.length === 0) return null;
  const lists =
    /(\d+\.\d+(?:\.\d+)?(?:\s*,\s*(?:and\s+)?|\s+and\s+)\d+\.\d+(?:\.\d+)?(?:\s*,\s*(?:and\s+)?\d+\.\d+(?:\.\d+)?)*)\s+are\s+([A-Z][A-Za-z]*)/g;
  const stale = [];
  for (const match of markdown.matchAll(lists)) {
    if (match[2] !== codename) continue;
    const listed = match[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map((item) => item.trim()).filter(Boolean);
    if (!listed.includes(version)) stale.push(match[0].replace(/\s+/g, " ").trim());
  }
  if (stale.length === 0) return null;
  return `A ${codename} version list omits ${version}: ${stale.join("; ")}`;
}

export function driftedVersions(versions) {
  const expected = versions[0]?.version;
  return versions.filter((item) => item.version !== expected);
}

/**
 * The published CLI has to stay the unscoped package nerdgram1337, with the
 * nerdgram command. version:sync copies the version. It does not rename it.
 *
 * @param {Record<string, any>} pkg
 * @param {string} expectedVersion
 * @returns {string | null}
 */
export function cliPackageError(pkg, expectedVersion) {
  if (!pkg || typeof pkg !== "object") return "cli/package.json could not be read.";
  if (pkg.name !== CLI_PACKAGE_NAME) {
    return `cli/package.json name must be ${CLI_PACKAGE_NAME}. Found ${pkg.name ?? "(missing)"}.`;
  }
  if (pkg.private === true) return "cli/package.json is private, so npm will not publish it.";
  const bin = pkg.bin && pkg.bin.nerdgram;
  if (typeof bin !== "string" || bin.length === 0) {
    return "cli/package.json must map the nerdgram command to a bin file.";
  }
  if (!pkg.publishConfig || pkg.publishConfig.access !== "public") {
    return "cli/package.json publishConfig.access must be public.";
  }
  const files = Array.isArray(pkg.files) ? pkg.files : [];
  if (!files.includes("bin") || !files.includes("dist")) {
    return "cli/package.json files must include bin and dist so the registry tarball can run.";
  }
  if (pkg.version !== expectedVersion) {
    return `cli/package.json version ${pkg.version ?? "(missing)"} does not match ${expectedVersion}. Run npm run version:sync from the project root.`;
  }
  return null;
}

function checkTree() {
const versions = VERSIONED_PACKAGES.map((file) => {
  const json = JSON.parse(readFileSync(join(root, file), "utf8"));
  return { file, version: json.version };
});

const expected = versions[0]?.version;
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (typeof expected !== "string" || !semver.test(expected)) {
  console.error(`Root package.json version must be a stable X.Y.Z. Got ${expected}.`);
  process.exit(1);
}

const named = currentCodename(root);
if (!named.ok) {
  console.error(named.error);
  process.exit(1);
}
const codename = named.codename;

const drifted = driftedVersions(versions);
if (drifted.length > 0) {
  console.error("package.json versions differ. The root package.json version is the source of truth.");
  console.error("Run npm run version:sync from the project root.");
  for (const item of versions) console.error(`  ${item.file}: ${item.version}`);
  process.exit(1);
}

const cliPkg = JSON.parse(readFileSync(join(root, "cli/package.json"), "utf8"));
const cliError = cliPackageError(cliPkg, expected);
if (cliError) {
  console.error(cliError);
  process.exit(1);
}
const cliLicensePath = join(root, "cli/LICENSE");
if (!existsSync(cliLicensePath) || readFileSync(cliLicensePath, "utf8") !== readFileSync(join(root, "LICENSE"), "utf8")) {
  console.error("cli/LICENSE must be a copy of the root LICENSE.");
  process.exit(1);
}

const dockerfile = readFileSync(join(root, "Dockerfile"), "utf8");
const versionArgs = [...dockerfile.matchAll(/^ARG NERDGRAM_VERSION=(\S+)\s*$/gm)].map((match) => match[1]);
if (versionArgs.length === 0 || versionArgs.some((version) => version !== expected)) {
  console.error(`Dockerfile ARG NERDGRAM_VERSION must be ${expected}. Found ${versionArgs.join(", ") || "none"}.`);
  process.exit(1);
}
const codenameArgs = [...dockerfile.matchAll(/^ARG NERDGRAM_CODENAME=(\S+)\s*$/gm)].map((match) => match[1]);
if (codenameArgs.length === 0 || codenameArgs.some((name) => name !== codename)) {
  console.error(`Dockerfile ARG NERDGRAM_CODENAME must be ${codename}. Found ${codenameArgs.join(", ") || "none"}.`);
  process.exit(1);
}
if (!dockerfile.includes('org.opencontainers.image.codename="${NERDGRAM_CODENAME}"')) {
  console.error("Dockerfile must label org.opencontainers.image.codename from NERDGRAM_CODENAME.");
  process.exit(1);
}
if (!dockerfile.includes("NERDGRAM_CODENAME=${NERDGRAM_CODENAME}")) {
  console.error("Dockerfile must bake NERDGRAM_CODENAME into the image environment.");
  process.exit(1);
}

const compose = readFileSync(join(root, "compose.yaml"), "utf8");
const imageLine = compose.match(/^\s*image:\s*(\S+)\s*$/m)?.[1];
if (imageLine !== "ghcr.io/networknerd1337/nerdgram1337:latest") {
  console.error(
    `compose.yaml image must be ghcr.io/networknerd1337/nerdgram1337:latest. Found ${imageLine ?? "none"}. A pinned tag is a local edit, not this file.`,
  );
  process.exit(1);
}
if (/^\s*build\s*:/m.test(compose)) {
  console.error("compose.yaml must not build an image. A local build belongs in compose.build.yaml as nerdgram1337:local.");
  process.exit(1);
}
const buildCompose = readFileSync(join(root, "compose.build.yaml"), "utf8");
if (!buildCompose.includes("image: nerdgram1337:local") || !buildCompose.includes(`NERDGRAM_VERSION: "${expected}"`)) {
  console.error(`compose.build.yaml must tag nerdgram1337:local and pin NERDGRAM_VERSION ${expected}.`);
  process.exit(1);
}
if (!buildCompose.includes(`NERDGRAM_CODENAME: "${codename}"`)) {
  console.error(`compose.build.yaml must pin NERDGRAM_CODENAME ${codename}.`);
  process.exit(1);
}

for (const file of ["package-lock.json", "client/package-lock.json", "server/package-lock.json"]) {
  const lock = JSON.parse(readFileSync(join(root, file), "utf8"));
  const top = lock.version;
  const nested = lock.packages?.[""]?.version;
  if (top !== expected || nested !== expected) {
    console.error(`${file} version must be ${expected}. Found ${top} and ${nested}.`);
    console.error("Run npm run version:sync from the project root.");
    process.exit(1);
  }
}

const releasesPath = join(root, "docs/releases.md");
const releasesMd = existsSync(releasesPath) ? readFileSync(releasesPath, "utf8") : null;
const treeTag = currentTreeTagError(releasesMd, expected, {
  imageBuild: typeof process.env.NERDGRAM_VERSION === "string" && process.env.NERDGRAM_VERSION.length > 0,
});
if (treeTag) {
  console.error(treeTag);
  process.exit(1);
}
const docsShip = bundledDocsShipError(root);
if (docsShip) {
  console.error(docsShip);
  process.exit(1);
}
for (const file of markdownFiles(root)) {
  const listError = staleCodenameListError(readFileSync(file, "utf8"), expected, codename);
  if (listError) {
    console.error(`${relative(root, file)}: ${listError}`);
    process.exit(1);
  }
}

const changelogPath = join(root, "CHANGELOG.md");
if (!existsSync(changelogPath)) {
  console.error("CHANGELOG.md is missing. The release notes section has to match package.json.");
  process.exit(1);
}
const changelog = readFileSync(changelogPath, "utf8");
const pending = unreleasedProblem(changelog);
if (pending) {
  console.error(pending);
  process.exit(1);
}
const section = findChangelogSection(changelog, expected);
if (!section) {
  console.error(`CHANGELOG.md needs a section for ${expected}, for example ## ${expected} "${codename}" - YYYY-MM-DD.`);
  process.exit(1);
}
if (section.codename !== codename) {
  console.error(
    `CHANGELOG heading for ${expected} must name the code name ${codename}. Found ${section.codename ?? "no code name"}.`,
  );
  process.exit(1);
}
if (!section.body) {
  console.error(`CHANGELOG.md section ${expected} is empty.`);
  process.exit(1);
}

if (!existsSync(join(root, "README.md"))) {
  console.error("README.md is missing.");
  process.exit(1);
}
assertMarkdownLinks(root);

console.log(
  `Version ${expected} ${codename} matches in root, client, server, cli (${CLI_PACKAGE_NAME}), Dockerfile, compose.build.yaml, and CHANGELOG.md. compose.yaml uses :latest. Markdown links resolve.`,
);
}

/**
 * The image build copies README.md and leaves out `docs/` and `screenshots/`
 * (see .dockerignore). A link into a directory this tree does not have is
 * skipped. A missing file whose parent directory is here still fails.
 *
 * @param {string} fromFile
 * @param {string} decodedPath
 * @returns {boolean}
 */
export function linkPointsOutsideThisTree(fromFile, decodedPath) {
  const parts = decodedPath.split("/");
  let dir = dirname(fromFile);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === "" || part === ".") continue;
    const next = join(dir, part);
    const hasMore = parts.slice(i + 1).some((item) => item !== "" && item !== ".");
    if (!existsSync(next)) return hasMore;
    dir = next;
  }
  return false;
}

/**
 * Relative links and anchors in project Markdown. `reference/` is the upstream
 * Mermaid syntax mirror. Its heading ids belong to that site, so it is not
 * part of this check.
 */
function assertMarkdownLinks(repoRoot) {
  const files = markdownFiles(repoRoot);
  const anchors = new Map();
  const problems = [];
  let skipped = 0;

  function anchorsOf(file) {
    const cached = anchors.get(file);
    if (cached) return cached;
    const text = readFileSync(file, "utf8");
    const { headings, headingIds } = markdownOutsideFences(text);
    const slugs = githubSlugs(headings);
    for (const id of headingIds) slugs.add(id);
    anchors.set(file, slugs);
    return slugs;
  }

  for (const file of files) {
    const { links } = markdownOutsideFences(readFileSync(file, "utf8"));
    for (const target of links) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//") || target.startsWith("/")) continue;
      const hashAt = target.indexOf("#");
      const pathPart = hashAt >= 0 ? target.slice(0, hashAt) : target;
      const hash = hashAt >= 0 ? target.slice(hashAt + 1) : "";
      const where = relative(repoRoot, file);
      if (!pathPart) {
        if (!hash) continue;
        const id = decodeURIComponent(hash);
        if (!anchorsOf(file).has(id)) problems.push(`${where}: missing anchor #${id}`);
        continue;
      }
      let decoded = pathPart;
      try {
        decoded = decodeURIComponent(pathPart);
      } catch {
        problems.push(`${where}: bad link ${target}`);
        continue;
      }
      const resolved = resolve(dirname(file), decoded);
      if (!existsSync(resolved)) {
        if (linkPointsOutsideThisTree(file, decoded)) {
          skipped += 1;
          continue;
        }
        problems.push(`${where}: missing file ${target}`);
        continue;
      }
      if (!hash) continue;
      if (!statSync(resolved).isFile() || !resolved.endsWith(".md")) {
        problems.push(`${where}: anchor on a non-markdown path ${target}`);
        continue;
      }
      const id = decodeURIComponent(hash);
      if (!anchorsOf(resolved).has(id)) problems.push(`${where}: missing anchor ${target}`);
    }
  }

  if (problems.length > 0) {
    console.error("Markdown links do not resolve.");
    for (const item of problems) console.error(`  ${item}`);
    process.exit(1);
  }
  if (skipped > 0) {
    console.log(`Markdown links skipped: ${skipped} (those directories are not in this tree).`);
  }
}

/**
 * The guides open on this machine from a git clone and the Docker image.
 * A Docs control that still points at GitHub, a missing anchor, an npm package
 * that ships the guides, or an image that leaves the guides out fails this check.
 *
 * @param {string} repoRoot
 * @returns {string | null}
 */
export function bundledDocsShipError(repoRoot) {
  const problems = [];
  const roots = ["client/src", "server/src"];
  const seenHref = new Set();
  for (const dir of roots) {
    for (const file of sourceFiles(join(repoRoot, dir))) {
      const text = readFileSync(file, "utf8");
      const rel = relative(repoRoot, file);
      if (text.includes("blob/main/docs")) problems.push(`${rel} still points a doc link at GitHub blob/main/docs.`);
      if (text.includes("tree/main/docs")) problems.push(`${rel} still points a doc link at GitHub tree/main/docs.`);
      if (loadsRawGithubDoc(text)) problems.push(`${rel} still loads a doc from raw.githubusercontent.com.`);
      for (const match of text.matchAll(/\/docs\/([A-Za-z0-9_./-]+\.md)(?:#([A-Za-z0-9_-]+))?/g)) {
        const repoPath = match[1] ?? "";
        const anchor = match[2] ?? "";
        const key = `${repoPath}#${anchor}`;
        if (seenHref.has(key)) continue;
        seenHref.add(key);
        checkDocTarget(repoRoot, problems, `${rel} href`, repoPath, anchor);
      }
    }
  }
  const links = readFileSync(join(repoRoot, "client/src/lib/docsLinks.ts"), "utf8");
  if (!links.includes('return `/docs/${target.replace(/^\\/+/, "")}`;') && !links.includes("return `/docs/")) {
    problems.push("docsHref must build a /docs/ path on this app.");
  }
  const pageDocs = [...links.matchAll(/:\s*"([^"]+)"/g)].map((match) => match[1] ?? "");
  for (const target of pageDocs) {
    const [file, anchor] = target.split("#");
    checkDocTarget(repoRoot, problems, "PAGE_DOCS", file ?? "", anchor ?? "");
  }
  const notice = readFileSync(join(repoRoot, "client/src/lib/sourceNotice.ts"), "utf8");
  for (const match of notice.matchAll(/heading:\s*"([^"]+)"/g)) {
    checkDocTarget(repoRoot, problems, "source notice", "docs/generate-from-data.md", githubSlug(match[1] ?? ""));
  }
  for (const match of notice.matchAll(/\n\s+name:\s*"([^"]+)"/g)) {
    checkDocTarget(repoRoot, problems, "source notice", "docs/translators.md", githubSlug(match[1] ?? ""));
  }
  const dockerfile = readFileSync(join(repoRoot, "Dockerfile"), "utf8");
  if (!dockerfile.includes("COPY docs docs")) {
    problems.push("Dockerfile build stage must COPY docs docs.");
  }
  if (!dockerfile.includes("scripts/allowed-dependencies.json")) {
    problems.push("Dockerfile build stage must copy scripts/allowed-dependencies.json.");
  }
  if (!dockerfile.includes("COPY --link --from=build /src/docs /app/docs")) {
    problems.push("Dockerfile runtime must copy /src/docs to /app/docs.");
  }
  if (!dockerfile.includes("COPY --link --from=build /src/README.md /src/SECURITY.md /src/CHANGELOG.md /app/")) {
    problems.push("Dockerfile runtime must copy README.md, SECURITY.md, and CHANGELOG.md.");
  }
  const clientPkg = JSON.parse(readFileSync(join(repoRoot, "client/package.json"), "utf8"));
  if (!clientPkg.dependencies?.["remark-gfm"]) {
    problems.push("client/package.json must depend on remark-gfm.");
  }
  const lock = readFileSync(join(repoRoot, "client/package-lock.json"), "utf8");
  if (!lock.includes('"remark-gfm"')) problems.push("client/package-lock.json must include remark-gfm.");
  const allowed = readFileSync(join(repoRoot, "scripts/allowed-dependencies.json"), "utf8");
  if (!allowed.includes("remark-gfm")) problems.push("scripts/allowed-dependencies.json must allow remark-gfm.");
  const cliPkg = JSON.parse(readFileSync(join(repoRoot, "cli/package.json"), "utf8"));
  const cliFiles = Array.isArray(cliPkg.files) ? cliPkg.files : [];
  if (cliFiles.includes("bundled-docs")) {
    problems.push("cli/package.json must not ship bundled-docs. Guides live in a git clone and the Docker image.");
  }
  const packScript = readFileSync(join(repoRoot, "scripts/build-cli-package.mjs"), "utf8");
  if (packScript.includes("bundled-docs")) {
    problems.push("scripts/build-cli-package.mjs must not stage bundled-docs.");
  }
  const ignorePath = join(repoRoot, ".dockerignore");
  for (const name of ["docs/images/diagram-checks.png", "docs/images/social-preview.png"]) {
    const linked = markdownMentions(repoRoot, name.split("/").pop() ?? name);
    if (linked) {
      problems.push(`${name} is linked from ${linked}, so the image must keep it.`);
      continue;
    }
    if (existsSync(ignorePath)) {
      const ignore = readFileSync(ignorePath, "utf8");
      if (!ignore.includes(name)) problems.push(`.dockerignore must exclude unused ${name}.`);
    } else if (existsSync(join(repoRoot, name))) {
      problems.push(`${name} is in the image. Exclude it.`);
    }
  }
  if (existsSync(ignorePath)) {
    const ignore = readFileSync(ignorePath, "utf8");
    if (ignore.includes("docs/demo.gif") || ignore.includes("**/*.gif")) {
      problems.push("docs/demo.gif is used by README.md and must stay in the image.");
    }
  } else if (!existsSync(join(repoRoot, "docs/demo.gif"))) {
    problems.push("docs/demo.gif is used by README.md and must stay in the image.");
  }
  for (const file of sourceFiles(join(repoRoot, "client/src"))) {
    if (file.endsWith("DocMarkdown.tsx")) continue;
    const sameTab = sameTabDocAnchor(readFileSync(file, "utf8"));
    if (sameTab) problems.push(`${relative(repoRoot, file)} has a same-tab docs link (${sameTab}). Use DocsLink.`);
  }
  return problems.length > 0 ? problems.join("\n") : null;
}

function sameTabDocAnchor(text) {
  const names = new Set();
  for (const match of text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*["'`](\/docs\/[^"'`]+)["'`]/g)) {
    names.add(match[1]);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const match of text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]+);/g)) {
      if (names.has(match[1])) continue;
      const expr = match[2] ?? "";
      const mentions = [...names].some((name) => new RegExp(`\\b${name}\\b`).test(expr));
      if (mentions || /["'`]\/docs\//.test(expr)) {
        names.add(match[1]);
        grew = true;
      }
    }
  }
  const tags = text.match(/<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/g) ?? [];
  for (const tag of tags) {
    if (/\btarget\s*=\s*["']_blank["']/.test(tag) || /\btarget\s*=\s*\{["']_blank["']\}/.test(tag)) continue;
    const href = /\bhref\s*=\s*(?:"(\/docs\/[^"]*)"|'(\/docs\/[^']*)'|\{([A-Za-z_$][\w$]*)\})/.exec(tag);
    if (!href) continue;
    if (href[1] || href[2] || (href[3] && names.has(href[3]))) return href[1] || href[2] || href[3];
  }
  return "";
}

function loadsRawGithubDoc(text) {
  for (const match of text.matchAll(/https?:\/\/[^\s"'`<>)]+/gi)) {
    let parsed;
    try {
      parsed = new URL(match[0]);
    } catch {
      continue;
    }
    if (parsed.hostname === "raw.githubusercontent.com") return true;
  }
  return false;
}

function checkDocTarget(repoRoot, problems, label, file, anchor) {
  if (!file || file.includes("..") || (!file.startsWith("docs/") && !["README.md", "SECURITY.md", "CHANGELOG.md"].includes(file))) {
    problems.push(`${label} target ${file}${anchor ? `#${anchor}` : ""} is not a bundled guide.`);
    return;
  }
  const full = join(repoRoot, file);
  if (!existsSync(full)) {
    problems.push(`${label} file is missing: ${file}`);
    return;
  }
  if (anchor && !headingSlugs(readFileSync(full, "utf8")).has(anchor)) {
    problems.push(`${label} anchor #${anchor} is missing from ${file}.`);
  }
}

function githubSlug(text) {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function markdownMentions(repoRoot, needle) {
  const files = ["README.md", "SECURITY.md", ...markdownFiles(join(repoRoot, "docs"))];
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\]\\([^)]*${escaped}\\)`);
  for (const file of files) {
    const full = file.startsWith(repoRoot) ? file : join(repoRoot, file);
    if (!existsSync(full)) continue;
    if (pattern.test(readFileSync(full, "utf8"))) return relative(repoRoot, full);
  }
  return "";
}

function sourceFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (name.endsWith(".ts") || name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

function headingSlugs(markdown) {
  const seen = new Map();
  const slugs = new Set();
  let fence = null;
  for (const line of markdown.split(/\r?\n/)) {
    const fenceMatch = /^(```+|~~~+)/.exec(line.trim());
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!heading) continue;
    const base = heading[2]
      .replace(/`([^`]+)`/g, "$1")
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    slugs.add(count === 0 ? base : `${base}-${count}`);
  }
  return slugs;
}

function markdownFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "reference" || name === ".git" || name === "bundled-docs") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) markdownFiles(full, out);
    else if (name.endsWith(".md")) out.push(full);
  }
  return out;
}

function markdownOutsideFences(markdown) {
  const headings = [];
  const headingIds = [];
  const links = [];
  let fence = null;
  for (const line of markdown.split(/\r?\n/)) {
    const fenceMatch = /^(```+|~~~+)/.exec(line.trim());
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      headings.push(headingText(heading[2]));
      for (const id of line.matchAll(/\]\(#([^)\s]+)\)/g)) headingIds.push(decodeURIComponent(id[1]));
    }
    for (const match of line.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      links.push(match[1]);
    }
  }
  return { headings, headingIds, links };
}

function headingText(raw) {
  return raw
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, "$1")
    .trim();
}

function githubSlugs(headings) {
  const seen = new Map();
  const slugs = new Set();
  for (const text of headings) {
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    slugs.add(count === 0 ? base : `${base}-${count}`);
  }
  return slugs;
}

const invoked = Boolean(process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (invoked) checkTree();
