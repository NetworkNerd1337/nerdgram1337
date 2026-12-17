import { escapeXml } from "../cableMap/svg.js";
import { DEFAULT_RUNBOOK_NAME, type RunbookDocument } from "./model.js";

const PREVIEW_LINE_CAP = 7;

function clip(line: string): string {
  return line.length > 44 ? `${line.slice(0, 43)}…` : line;
}

/** Card preview: the name, the change number and state, then the first few tasks. Text uses currentColor so it follows the theme. */
export function runbookPreviewSvg(doc: RunbookDocument): string {
  const title = doc.name.trim() || DEFAULT_RUNBOOK_NAME;
  const lines = [title];
  const header = [doc.fields.changeNumber, doc.fields.changeType, doc.fields.state]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
  if (header) lines.push(clip(header));
  if (doc.steps.length === 0) {
    lines.push("No steps yet");
  } else {
    lines.push(`${doc.steps.length} ${doc.steps.length === 1 ? "step" : "steps"}`);
    for (const step of doc.steps) {
      const task = step.task.trim();
      if (!task) continue;
      const phase = step.phase.trim();
      lines.push(clip(phase ? `${phase}: ${task}` : task));
      if (lines.length >= PREVIEW_LINE_CAP) break;
    }
  }
  const height = 28 + lines.length * 18;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="${height}" viewBox="0 0 320 ${height}">`,
    `<rect width="320" height="${height}" fill="transparent"/>`,
  ];
  lines.forEach((line, index) => {
    const size = index === 0 ? 15 : 12;
    parts.push(
      `<text x="12" y="${22 + index * 18}" fill="currentColor" font-family="sans-serif" font-size="${size}">${escapeXml(line)}</text>`,
    );
  });
  parts.push("</svg>");
  return parts.join("");
}
