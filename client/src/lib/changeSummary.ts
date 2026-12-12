/** Plain-text copy of the Change Summary. One bullet per line. */
export function changeSummaryText(lines: readonly string[]): string {
  return lines.map((line) => `- ${line}`).join("\n");
}
