import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { currentCodename } from "./codenames.mjs";

/** Keep this list equal to TRANSLATOR_INFRA in server/src/translators/infra.ts. */
const TRANSLATOR_INFRA = ["bundled", "helpers", "index", "infra", "limits", "registry", "request", "run", "types"];

/** Keep this list equal to EXPORTER_INFRA in server/src/exporters/infra.ts. */
const EXPORTER_INFRA = ["bundled", "helpers", "index", "infra", "limits", "registry", "request", "resolve", "run", "types"];

/**
 * Packages copied into cli/dist from server/node_modules instead of installed with the CLI.
 * npm ignores `overrides` in a published package, so a CLI install would get the versions
 * cheerio asks for, not the patched ones in server/package-lock.json. Only cheerio is
 * imported. The rest are what its slim build loads.
 */
const BUNDLED_PACKAGES = [
  "cheerio",
  "cheerio-select",
  "boolbase",
  "css-select",
  "css-what",
  "dom-serializer",
  "domelementtype",
  "domhandler",
  "domutils",
  "entities",
  "htmlparser2",
  "nth-check",
];

/** The release job installs the root packages only, so fetch the locked server ones when they are missing. */
function installServerPackages(repoRoot) {
  if (existsSync(join(repoRoot, "server/node_modules/cheerio/package.json"))) return;
  console.error("Installing the server packages that the CLI bundles.");
  // Drop the settings and tokens npm passes to a prepack script.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name) && !/^(NODE_AUTH_TOKEN|NPM_TOKEN)$/.test(name)),
  );
  execFileSync("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: join(repoRoot, "server"),
    env,
    // npm pack --json reads stdout.
    stdio: ["ignore", 2, 2],
  });
}

/** The folder of each npm package that esbuild copied, such as server/node_modules/cheerio. */
function bundledFolders(metafile) {
  const folders = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input);
    if (match) folders.add(match[1]);
  }
  return [...folders].sort();
}

/** Copied code keeps its license text, as MIT and BSD require. */
function licenseNotices(repoRoot, folders) {
  const notices = folders.map((folder) => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, folder, "package.json"), "utf8"));
    const file = readdirSync(join(repoRoot, folder)).find((name) => /^licen[cs]e/i.test(name));
    const text = file ? readFileSync(join(repoRoot, folder, file), "utf8").trim() : `License: ${pkg.license}. The package has no license file.`;
    return `${pkg.name} ${pkg.version} (${pkg.license})\n\n${text}`;
  });
  return `nerdgram1337 includes code from these packages.\n\n${notices.join(`\n\n${"-".repeat(72)}\n\n`)}\n`;
}

function moduleBundlePlugin(repoRoot, folder, infra, exportName, predicate) {
  const dir = join(repoRoot, folder);
  const filePattern = new RegExp(`[\\\\/]${folder.split("/").pop()}[\\\\/]bundled\\.ts$`);
  return {
    name: `nerdgram-${folder.split("/").pop()}`,
    setup(build) {
      build.onLoad({ filter: filePattern }, () => {
        const bases = readdirSync(dir)
          .filter((name) => name.endsWith(".ts") && !name.endsWith(".d.ts"))
          .map((name) => name.slice(0, -".ts".length))
          .filter((base) => !infra.includes(base))
          .sort();
        const imports = bases.map((base, index) => `import * as m${index} from ${JSON.stringify(`./${base}.ts`)};`);
        const taken = bases.map((base, index) => `take(m${index}, ${JSON.stringify(`${base}.ts`)})`);
        const contents = `${imports.join("\n")}
function take(mod, file) {
  const value = mod.default;
  if (!value || typeof value !== "object" || !(${predicate}) || typeof value.id !== "string") {
    throw new Error(file + " must default-export a module.");
  }
  return value;
}
export const ${exportName} = [${taken.join(", ")}];
`;
        return { contents, loader: "js", resolveDir: dir };
      });
    },
  };
}

function translatorBundlePlugin(repoRoot) {
  return moduleBundlePlugin(
    repoRoot,
    "server/src/translators",
    TRANSLATOR_INFRA,
    "bundledTranslators",
    "typeof value.convert === \"function\"",
  );
}

function exporterBundlePlugin(repoRoot) {
  return moduleBundlePlugin(
    repoRoot,
    "server/src/exporters",
    EXPORTER_INFRA,
    "bundledExporters",
    "typeof value.export === \"function\"",
  );
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outdir = join(root, "cli", "dist");
const named = currentCodename(root);
if (!named.ok) {
  console.error(named.error);
  process.exit(1);
}
const versionLabel = `v${named.version} ${named.codename}`;

let esbuild;
try {
  esbuild = (await import("esbuild")).default;
} catch {
  console.error("esbuild is not installed. From the repository root, run npm ci, then pack the CLI again.");
  process.exit(1);
}

installServerPackages(root);
rmSync(outdir, { recursive: true, force: true });

const dependenciesOf = (file) => Object.keys(JSON.parse(readFileSync(join(root, file), "utf8")).dependencies ?? {});
// Imports of server packages stay imports. Some are in chunks that only the server loads.
const external = new Set([...dependenciesOf("cli/package.json"), ...dependenciesOf("server/package.json")]);
for (const name of BUNDLED_PACKAGES) external.delete(name);
const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: { cli: "server/src/cli.ts" },
  plugins: [translatorBundlePlugin(root), exporterBundlePlugin(root)],
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "node",
  target: "node20",
  outdir,
  chunkNames: "chunk-[hash]",
  external: [...external].flatMap((name) => [name, `${name}/*`]),
  metafile: true,
  define: {
    __NERDGRAM_VERSION_LABEL__: JSON.stringify(versionLabel),
  },
  sourcemap: false,
  legalComments: "none",
  logOverride: { "empty-glob": "silent" },
});

const folders = bundledFolders(result.metafile);
const unexpected = folders.filter((folder) => !BUNDLED_PACKAGES.includes(folder.split("node_modules/").pop()));
if (unexpected.length > 0) {
  console.error(`cli/dist would copy in ${unexpected.join(", ")}. Add it to cli/package.json, or to BUNDLED_PACKAGES if it should be bundled.`);
  process.exit(1);
}
writeFileSync(join(outdir, "THIRD-PARTY-LICENSES.txt"), licenseNotices(root, folders));

const entry = readFileSync(join(outdir, "cli.js"), "utf8");
const startup = [
  "puppeteer",
  "mermaid",
  "@mermaid-js/plugin-hand-drawn",
  "@mermaid-js/plugin-math",
  "@mermaid-js/layout-elk",
  "@mermaid-js/layout-grid",
  "@mermaid-js/layout-tidy-tree",
  "yaml",
];
const leaked = startup.filter((name) => new RegExp(`from ["']${name}["']`).test(entry));
if (Object.keys(result.metafile.outputs["cli/dist/cli.js"].inputs).some((input) => input.includes("node_modules/"))) {
  leaked.push("a bundled package");
}
if (leaked.length > 0) {
  console.error(`cli/dist/cli.js imports ${leaked.join(", ")} at startup. nerdgram --help has to run before those load.`);
  process.exit(1);
}

console.error("Built cli/dist from server/src/cli.ts.");
