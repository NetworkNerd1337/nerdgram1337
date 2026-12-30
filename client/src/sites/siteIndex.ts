/**
 * `index.html` of an exported site package: the site page as one file that
 * works offline. It has no script and loads nothing from the network. Copies
 * are linked first, because anyone can open them.
 */
import { filledSiteDetails, linkName, SITE_LINK_INFO, SITE_LINK_KINDS, type SiteDocument, type SiteLinkKind } from "../../../server/src/sites/model.ts";
import type { SiteItem, SitePage } from "../../../server/src/sites/page.ts";
import { circuitTable, subnetTable, vlanTable } from "./siteTables";

export type IndexFile = { path: string; label: string; role: "copy" | "original" | "data"; format: string };
export type IndexDocument = { kind: SiteLinkKind; item: SiteItem; files: IndexFile[]; problem?: string };

function escape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function href(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

const STYLE = `
:root { color-scheme: light dark; --ink: #1c2420; --soft: #4a5650; --line: #c9d2cc; --page: #f4f6f8; --card: #ffffff; --link: #1f5d7a; --warn-ink: #6b3d00; --warn-bg: #fff3dc; }
@media (prefers-color-scheme: dark) { :root { --ink: #eef2f0; --soft: #b8c2bd; --line: #3b4540; --page: #151a18; --card: #1e2522; --link: #8fc9e6; --warn-ink: #ffd99a; --warn-bg: #3a2c12; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 15px/1.5 Arial, "Liberation Sans", Helvetica, sans-serif; overflow-wrap: anywhere; }
main { max-width: 1120px; margin: 0 auto; padding: 32px 24px 48px; }
h1 { margin: 0 0 4px; font-size: 28px; line-height: 1.25; }
h2 { margin: 36px 0 12px; font-size: 20px; }
h3 { margin: 0; font-size: 16px; }
p { margin: 0; }
a { color: var(--link); }
.soft { color: var(--soft); }
dl { display: grid; grid-template-columns: minmax(120px, 220px) 1fr; gap: 6px 20px; margin: 20px 0 0; }
dt { color: var(--soft); }
dd { margin: 0; white-space: pre-wrap; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
.card { display: flex; flex-direction: column; gap: 10px; padding: 16px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
.card img { width: 100%; height: 180px; object-fit: contain; background: #ffffff; border: 1px solid var(--line); border-radius: 4px; }
.links { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 0; padding: 0; list-style: none; }
.warn { padding: 8px 12px; color: var(--warn-ink); background: var(--warn-bg); border-radius: 6px; }
.table { overflow-x: auto; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; overflow-wrap: normal; }
th, td { padding: 8px 12px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line); }
tr:last-child td { border-bottom: 0; }
th { color: var(--soft); white-space: nowrap; }
footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid var(--line); color: var(--soft); }
@media (max-width: 560px) { main { padding: 20px 16px 32px; } dl { grid-template-columns: 1fr; gap: 2px; } dd { margin-bottom: 8px; } }
@media print { body { background: #ffffff; } .card { break-inside: avoid; } }
`;

function table(rows: readonly (readonly string[])[]): string {
  const [header = [], ...body] = rows;
  const head = header.map((cell) => `<th scope="col">${escape(cell)}</th>`).join("");
  const lines = body.map((row) => `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("\n");
  return `<div class="table"><table><thead><tr>${head}</tr></thead><tbody>\n${lines}\n</tbody></table></div>`;
}

/** A table, and a line under it when it holds only the first rows. */
function listed(rows: readonly (readonly string[])[], total: number): string {
  const shown = rows.length - 1;
  return shown < total ? `${table(rows)}\n<p class="soft">The first ${shown} of ${total} rows.</p>` : table(rows);
}

function section(heading: string, body: string): string {
  return `<section>\n<h2>${escape(heading)}</h2>\n${body}\n</section>`;
}

function fileLinks(files: readonly IndexFile[]): string {
  const order = { copy: 0, original: 1, data: 2 };
  const sorted = [...files].sort((a, b) => order[a.role] - order[b.role]);
  return `<ul class="links">${sorted.map((file) => `<li><a href="${href(file.path)}">${escape(file.label)}</a></li>`).join("")}</ul>`;
}

function card(entry: IndexDocument): string {
  const { item } = entry;
  // The panels of a cable map read better at this size than its wide table.
  const pictures = entry.files.filter((file) => file.format === "PNG");
  const picture = pictures.find((file) => file.path.endsWith("-panels.png")) ?? pictures[0];
  const notes = [item.detail, item.rows ? "Only this site's rows" : ""].filter(Boolean).join(" · ");
  const lines = [
    `<h3>${escape(item.name)}</h3>`,
    ...(notes ? [`<p class="soft">${escape(notes)}</p>`] : []),
    ...(picture ? [`<a href="${href(picture.path)}"><img src="${href(picture.path)}" alt="Picture of ${escape(item.name)}" loading="lazy"></a>`] : []),
    ...(entry.problem ? [`<p class="warn">No copy could be made of this document: ${escape(entry.problem)}</p>`] : []),
    ...(entry.files.length > 0 ? [fileLinks(entry.files)] : []),
  ];
  return `<article class="card">\n${lines.join("\n")}\n</article>`;
}

export function siteIndexHtml(input: {
  document: SiteDocument;
  page: SitePage;
  documents: readonly IndexDocument[];
  leftOut: readonly { kind: SiteLinkKind; path: string; message: string }[];
  exportedAt: Date;
  /** The page on its own, with no files beside it. */
  pageOnly?: boolean;
}): string {
  const { document, page, documents, leftOut } = input;
  const title = document.name.trim() || "Site package";
  const details = filledSiteDetails(document);
  const parts: string[] = [];
  if (page.changes.length > 0) {
    parts.push(
      section(
        "Upcoming changes",
        table([
          ["Change", "Name", "State", "Planned start", "Planned end"],
          ...page.changes.map((change) => [change.changeNumber, change.name, change.running ? `${change.state} (in progress)`.trim() : change.state, change.plannedStart, change.past ? `${change.plannedEnd || change.plannedStart} (window passed)` : change.plannedEnd]),
        ]),
      ),
    );
  }
  for (const kind of SITE_LINK_KINDS) {
    const entries = documents.filter((entry) => entry.kind === kind);
    if (entries.length === 0) continue;
    parts.push(section(SITE_LINK_INFO[kind].title, `<div class="cards">\n${entries.map(card).join("\n")}\n</div>`));
    if (kind === "circuits" && page.circuits.total > 0) parts.push(section("Circuits", listed(circuitTable(page.circuits.rows), page.circuits.total)));
    if (kind === "ipplans" && page.subnets.total > 0) parts.push(section("Subnets", listed(subnetTable(page.subnets.rows), page.subnets.total)));
    if (kind === "ipplans" && page.vlans.total > 0) parts.push(section("VLANs", listed(vlanTable(page.vlans.rows), page.vlans.total)));
  }
  if (leftOut.length > 0) {
    parts.push(
      section(
        "Not included",
        table([["Document", "Type", "Reason"], ...leftOut.map((entry) => [linkName(entry.path), SITE_LINK_INFO[entry.kind].one, entry.message])]),
      ),
    );
  }
  const exported = input.exportedAt.toISOString().replace("T", " ").slice(0, 16);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>
<h1>${escape(title)}</h1>
<p class="soft">Site package · ${documents.length} ${documents.length === 1 ? "document" : "documents"}</p>
${details.length > 0 ? `<dl>\n${details.map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join("\n")}\n</dl>` : ""}
</header>
${parts.join("\n")}
<footer><p>Exported from NerdGram1337 on ${exported} UTC.${input.pageOnly ? "" : ' The PDF, PNG, HTML, and CSV copies open without NerdGram. <a href="manifest.json">manifest.json</a> lists every file.'}</p></footer>
</main>
</body>
</html>
`;
}
