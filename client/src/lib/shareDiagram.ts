import { api } from "../api";
import { buildShareHtml } from "../../../server/src/shareHtml.ts";
import { parseDiagram } from "./frontMatter";
import { renderForExport } from "./mermaidRender";

/** Read a saved diagram, render it, and download one offline HTML file. */
export async function downloadShareHtml(path: string, title: string): Promise<void> {
  const file = await api.readFile(path);
  const parsed = parseDiagram(file.content);
  const svg = await renderForExport(file.content);
  const heading = parsed.title?.trim() || title || "diagram";
  const html = buildShareHtml({ title: heading, description: parsed.description, svg });
  const safe = heading.replace(/[^\w.-]+/g, "_") || "diagram";
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safe}.html`;
  anchor.click();
  URL.revokeObjectURL(url);
}
