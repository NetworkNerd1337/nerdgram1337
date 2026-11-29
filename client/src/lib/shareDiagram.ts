import { api } from "../api";
import { buildShareHtml, shareForeground } from "../../../server/src/shareHtml.ts";
import { exportBackgroundColor } from "./exportSvg";
import { parseDiagram, FALLBACK_THEME } from "./frontMatter";
import { renderForShare } from "./mermaidRender";
import { backgroundFromSvg, themeBackground } from "./svgBackground";

/** Read a saved diagram, render it, and download one offline HTML file. */
export async function downloadShareHtml(path: string, title: string): Promise<void> {
  const file = await api.readFile(path);
  const parsed = parseDiagram(file.content);
  const svg = await renderForShare(file.content);
  const heading = parsed.title?.trim() || title || "diagram";
  const background =
    exportBackgroundColor({
      fromSvg: backgroundFromSvg(svg),
      fromTheme: themeBackground(parsed.theme ?? FALLBACK_THEME, parsed.themeVariables),
    }) ?? "#ffffff";
  const html = buildShareHtml({
    title: heading,
    description: parsed.description,
    svg,
    background,
    foreground: shareForeground(background),
  });
  const safe = heading.replace(/[^\w.-]+/g, "_") || "diagram";
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safe}.html`;
  anchor.click();
  URL.revokeObjectURL(url);
}
