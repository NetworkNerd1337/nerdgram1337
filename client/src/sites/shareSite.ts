import { api } from "../api";
import type { SiteDocument } from "../../../server/src/sites/model.ts";
import type { SiteOverview } from "../../../server/src/sites/page.ts";
import { displayName } from "../lib/paths";
import { saveShareFile, shareDownloadName } from "../lib/shareDiagram";
import { siteIndexHtml } from "./siteIndex";

/** The site page as one offline HTML file: details, tables, and the list of documents, without the documents themselves. */
export function siteShareHtml(document: SiteDocument, overview: SiteOverview, now = new Date()): { html: string; filename: string } {
  const html = siteIndexHtml({
    document,
    page: { ...overview, changes: overview.changes.filter((change) => change.linked) },
    documents: overview.items.filter((item) => item.status === "ok").map((item) => ({ kind: item.kind, item, files: [] })),
    leftOut: overview.items.filter((item) => item.status !== "ok").map((item) => ({ kind: item.kind, path: item.path, message: item.message ?? "" })),
    exportedAt: now,
    pageOnly: true,
  });
  return { html, filename: shareDownloadName(document.name, "site-package") };
}

/** Read a saved package and download its page as one offline HTML file. */
export async function downloadSiteShareHtml(path: string): Promise<void> {
  const file = await api.readSite(path);
  const shared = siteShareHtml({ ...file.document, name: displayName(file.path) }, await api.siteOverview(file.path, file.document));
  saveShareFile(shared.html, shared.filename);
}
