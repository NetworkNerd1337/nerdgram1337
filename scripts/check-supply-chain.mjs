import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const shaPin = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/;
const installHooks = ["preinstall", "install", "postinstall"];
const licenseOperators = new Set(["AND", "OR", "WITH"]);

export const WORKSPACE_PACKAGES = [
  "package.json",
  "client/package.json",
  "server/package.json",
  "cli/package.json",
  "e2e/package.json",
];

const DOCS_LINK = "docs/developing.md#technology-stack";

function workflowFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...workflowFiles(full));
    else if (name.endsWith(".yml") || name.endsWith(".yaml")) files.push(full);
  }
  return files;
}

function packageFiles(dir, found = []) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return found;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === ".git") continue;
    const full = join(dir, name);
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.isDirectory()) packageFiles(full, found);
    else if (name === "package.json") found.push(full);
  }
  return found;
}

export function unpinnedUses(text) {
  const problems = [];
  const lines = String(text).split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const match = /^\s*-?\s*uses:\s*([^#\s]+)/.exec(line);
    if (!match) continue;
    const uses = match[1];
    if (uses.startsWith("./") || uses.startsWith("docker://")) continue;
    if (!shaPin.test(uses)) problems.push({ line: index + 1, uses });
  }
  return problems;
}

export function installScriptProblems(pkg) {
  const scripts = pkg && typeof pkg.scripts === "object" && pkg.scripts ? pkg.scripts : {};
  return installHooks.filter((name) => Object.prototype.hasOwnProperty.call(scripts, name));
}

export function dependencyNames(pkg, field) {
  const value = pkg && typeof pkg[field] === "object" && pkg[field] ? pkg[field] : {};
  return Object.keys(value).sort();
}

export function licenseIds(license) {
  if (license == null) return [];
  if (Array.isArray(license)) return license.flatMap((item) => licenseIds(item));
  if (typeof license === "object") return licenseIds(license.type ?? license.name);
  return (String(license).match(/[A-Za-z0-9][A-Za-z0-9.+-]*/g) ?? []).filter(
    (id) => !licenseOperators.has(id.toUpperCase()),
  );
}

/** An OR expression is allowed when one side is. An AND expression needs every side. */
export function licenseAllowed(license, allowed) {
  const ids = licenseIds(license);
  if (ids.length === 0) return false;
  const text = typeof license === "string" ? license : "";
  if (/\bAND\b/.test(text)) return ids.every((id) => allowed.has(id));
  return ids.some((id) => allowed.has(id));
}

export function allowlistProblems(manifests, allowlist) {
  const problems = [];
  const listed = allowlist && typeof allowlist.packages === "object" && allowlist.packages ? allowlist.packages : {};
  const seen = new Set();
  for (const manifest of manifests) {
    seen.add(manifest.file);
    const entry = listed[manifest.file] ?? {};
    for (const field of ["dependencies", "devDependencies"]) {
      const allowed = new Set(entry[field] ?? []);
      const actual = manifest[field] ?? [];
      for (const name of actual) {
        if (!allowed.has(name)) {
          problems.push(`${manifest.file} ${field} ${name} is not on the allowlist. See ${DOCS_LINK}.`);
        }
      }
      for (const name of allowed) {
        if (!actual.includes(name)) {
          problems.push(`${manifest.file} ${field} ${name} is on the allowlist but not in package.json. See ${DOCS_LINK}.`);
        }
      }
    }
  }
  for (const file of Object.keys(listed)) {
    if (!seen.has(file)) problems.push(`${file} is on the allowlist but has no package.json. See ${DOCS_LINK}.`);
  }
  return problems;
}

export function readInstalledLicense(repoRoot, importerFile, name) {
  const importerDir = dirname(join(repoRoot, importerFile));
  const candidates = [
    join(importerDir, "node_modules", name, "package.json"),
    join(repoRoot, "node_modules", name, "package.json"),
    join(repoRoot, "server", "node_modules", name, "package.json"),
    join(repoRoot, "client", "node_modules", name, "package.json"),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      return pkg.license ?? pkg.licenses ?? null;
    } catch {
      return null;
    }
  }
  return undefined;
}

export function installedLicenseProblems(repoRoot, manifests, allowedLicenses) {
  const installed = ["", "client", "server", "cli"].some((dir) => existsSync(join(repoRoot, dir, "node_modules")));
  if (!installed) return [];
  const allowed = new Set(allowedLicenses);
  const problems = [];
  for (const manifest of manifests) {
    // The browser tests are installed on their own, in the browser acceptance job. It runs this check too.
    if (manifest.file === "e2e/package.json" && !existsSync(join(repoRoot, "e2e", "node_modules"))) continue;
    for (const field of ["dependencies", "devDependencies"]) {
      for (const name of manifest[field] ?? []) {
        const license = readInstalledLicense(repoRoot, manifest.file, name);
        if (license === undefined) {
          problems.push(`${name} is not installed, so its license could not be checked. See ${DOCS_LINK}.`);
          continue;
        }
        if (!licenseAllowed(license, allowed)) {
          const shown = typeof license === "string" ? license : licenseIds(license).join(" ") || "unknown";
          problems.push(`${name} license ${shown} is not allowed. See ${DOCS_LINK}.`);
        }
      }
    }
  }
  return problems;
}

function workspaceManifests(repoRoot) {
  return WORKSPACE_PACKAGES.map((file) => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, file), "utf8"));
    return {
      file,
      dependencies: dependencyNames(pkg, "dependencies"),
      devDependencies: dependencyNames(pkg, "devDependencies"),
    };
  });
}

function checkRepo(repoRoot) {
  const problems = [];
  const workflowDir = join(repoRoot, ".github", "workflows");
  for (const file of workflowFiles(workflowDir)) {
    const text = readFileSync(file, "utf8");
    for (const item of unpinnedUses(text)) {
      problems.push(`${relative(repoRoot, file)}:${item.line} uses ${item.uses} is not a 40-character SHA pin.`);
    }
  }
  for (const file of packageFiles(repoRoot)) {
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      problems.push(`${relative(repoRoot, file)} is not valid JSON.`);
      continue;
    }
    const hooks = installScriptProblems(pkg);
    if (hooks.length > 0) {
      problems.push(`${relative(repoRoot, file)} must not define ${hooks.join(", ")}.`);
    }
  }
  const allowFile = join(repoRoot, "scripts", "allowed-dependencies.json");
  if (!existsSync(allowFile)) {
    problems.push(`scripts/allowed-dependencies.json is missing. See ${DOCS_LINK}.`);
    return problems;
  }
  let allowlist;
  try {
    allowlist = JSON.parse(readFileSync(allowFile, "utf8"));
  } catch {
    problems.push(`scripts/allowed-dependencies.json is not valid JSON. See ${DOCS_LINK}.`);
    return problems;
  }
  const manifests = workspaceManifests(repoRoot);
  problems.push(...allowlistProblems(manifests, allowlist));
  const licenses = Array.isArray(allowlist.licenses) ? allowlist.licenses : [];
  problems.push(...installedLicenseProblems(repoRoot, manifests, licenses));
  return problems;
}

function selfCheck() {
  const bad = unpinnedUses("      - uses: actions/checkout@v4\n");
  if (bad.length !== 1) throw new Error("self-check missed a tag pin");
  const good = unpinnedUses("      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567 # v4.4.0\n");
  if (good.length !== 0) throw new Error("self-check rejected a SHA pin");
  const local = unpinnedUses("      - uses: ./.github/actions/local\n");
  if (local.length !== 0) throw new Error("self-check rejected a local action");
  if (!installScriptProblems({ scripts: { postinstall: "node x" } }).includes("postinstall")) {
    throw new Error("self-check missed postinstall");
  }
  if (installScriptProblems({ scripts: { test: "vitest" } }).length !== 0) {
    throw new Error("self-check flagged an ordinary script");
  }
  const allowed = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD"]);
  if (!licenseAllowed("MIT", allowed) || !licenseAllowed("MIT OR Apache-2.0", allowed)) {
    throw new Error("self-check rejected a permissive license");
  }
  if (licenseAllowed("GPL-3.0", allowed) || licenseAllowed("MIT AND GPL-3.0", allowed)) {
    throw new Error("self-check accepted a disallowed license");
  }
  const extra = allowlistProblems(
    [{ file: "server/package.json", dependencies: ["left-pad"], devDependencies: [] }],
    { packages: { "server/package.json": { dependencies: [], devDependencies: [] } } },
  );
  if (!extra.some((line) => line.includes("left-pad"))) throw new Error("self-check missed an unlisted package");
}

const invoked = Boolean(process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (invoked) {
  selfCheck();
  const problems = checkRepo(root);
  if (problems.length > 0) {
    console.error("Supply-chain check failed:");
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log("Workflow actions are SHA-pinned, direct dependencies are allowlisted, and no package.json install hook was added.");
}
