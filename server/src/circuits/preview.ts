import { escapeXml } from "../cableMap/svg.js";
import { DEFAULT_INVENTORY_NAME, type CircuitInventoryDocument } from "./model.js";

const PREVIEW_LINE_CAP = 7;

/** Card preview: the name, then a few circuits as "carrier · circuit ID · bandwidth". Text uses currentColor so it follows the theme. */
export function circuitPreviewSvg(doc: CircuitInventoryDocument): string {
  const title = doc.name.trim() || DEFAULT_INVENTORY_NAME;
  const lines = [title];
  if (doc.circuits.length === 0) {
    lines.push("No circuits yet");
  } else {
    lines.push(`${doc.circuits.length} ${doc.circuits.length === 1 ? "circuit" : "circuits"}`);
    for (const circuit of doc.circuits) {
      const line = [circuit.carrier, circuit.circuitId, circuit.bandwidth]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" · ");
      if (!line) continue;
      lines.push(line.length > 44 ? `${line.slice(0, 43)}…` : line);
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
