/**
 * A document name as a download file name, without its extension. Spaces and
 * letters stay as they are. Characters that a file system refuses become "-".
 */
export function exportFileStem(name: string, fallback: string): string {
  // oxlint-disable-next-line no-control-regex
  return name.trim().replace(/[<>:"|?*\\/\u0000-\u001f]+/g, "-") || fallback;
}
