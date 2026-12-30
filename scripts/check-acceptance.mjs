// Keeps docs/acceptance.md and the browser tests in e2e/tests/ the same list.
// Runs in CI on every pull request. Node built-ins only. It fails when:
//
// 1. a row has no test, or a test has no row;
// 2. an ID is used twice, in the list or in the tests;
// 3. a row and its test disagree on whether it is in the quick set;
// 4. a test is skipped, focused, or marked fixme. Fix the test or the app.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Rows of the checklist: `| ID | What must work | Yes or empty |`.
 *
 * @param {string} markdown
 */
export function acceptanceRows(markdown) {
  return [...markdown.matchAll(/^\| ([A-Z]+\d+) \|.*\| *(Yes)? *\|$/gm)].map((match) => ({ id: match[1], quick: match[2] === "Yes" }));
}

/**
 * The tests in one spec file, and any that are switched off.
 *
 * @param {string} source
 */
export function acceptanceTests(source) {
  const tests = [...source.matchAll(/\btest\(\s*(["'`])(.*?)\1\s*,\s*(\{ tag: "@quick" \})?/g)].map((match) => ({
    id: /^([A-Z]+\d+) /.exec(match[2])?.[1] ?? null,
    title: match[2],
    quick: Boolean(match[3]),
  }));
  const off = [...source.matchAll(/\btest(?:\.describe)?\.(skip|only|fixme|fail)\b/g)].map((match) => match[1]);
  return { tests, off };
}

/**
 * @param {string} markdown
 * @param {readonly { file: string, source: string }[]} specs
 * @returns {string[]}
 */
export function acceptanceProblems(markdown, specs) {
  const problems = [];
  const rows = new Map();
  for (const row of acceptanceRows(markdown)) {
    if (rows.has(row.id)) problems.push(`${row.id} is listed twice in docs/acceptance.md.`);
    rows.set(row.id, row);
  }
  if (rows.size === 0) problems.push("docs/acceptance.md has no rows.");
  const seen = new Map();
  for (const { file, source } of specs) {
    const { tests, off } = acceptanceTests(source);
    for (const word of off) problems.push(`${file}: test.${word} is not allowed. Fix the test or the app.`);
    for (const { id, title, quick } of tests) {
      if (!id) {
        problems.push(`${file}: the test "${title}" does not start with a row ID, such as "L1 ".`);
        continue;
      }
      if (seen.has(id)) problems.push(`${id} has two tests, in ${seen.get(id)} and ${file}.`);
      seen.set(id, file);
      const row = rows.get(id);
      if (!row) problems.push(`${file}: ${id} is not a row of docs/acceptance.md.`);
      else if (row.quick !== quick) problems.push(`${id}: docs/acceptance.md says ${row.quick ? "quick" : "not quick"}, and its test in ${file} says ${quick ? "@quick" : "no @quick tag"}.`);
    }
  }
  for (const id of rows.keys()) if (!seen.has(id)) problems.push(`${id} is in docs/acceptance.md, and no test in e2e/tests/ starts with "${id} ".`);
  return problems;
}

const invoked = Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (invoked) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const markdown = readFileSync(path.join(root, "docs", "acceptance.md"), "utf8");
  const specs = readdirSync(path.join(root, "e2e", "tests"))
    .filter((name) => name.endsWith(".spec.ts"))
    .sort()
    .map((name) => ({ file: `e2e/tests/${name}`, source: readFileSync(path.join(root, "e2e", "tests", name), "utf8") }));
  const problems = acceptanceProblems(markdown, specs);
  if (problems.length > 0) {
    console.error("Acceptance check failed:");
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  const rows = acceptanceRows(markdown);
  console.log(`${rows.length} acceptance rows, each with a browser test. ${rows.filter((row) => row.quick).length} are in the quick set.`);
}
