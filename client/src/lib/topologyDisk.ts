import { readTopologyPath, replaceTopologyPath } from "../../../server/src/diagramData.ts";

export function canonicalTopologyFile(diagramPath: string): string {
  const parts = diagramPath.split("/").filter(Boolean);
  const file = parts.pop() ?? "";
  const stem = file.replace(/\.mmd$/i, "");
  const name = `${stem}.topology.json`;
  return parts.length > 0 ? `${parts.join("/")}/${name}` : name;
}

/**
 * Keep unsaved editor text and take the disk baseline from the topology write.
 * Only a sidecar path of `<same dir>/<stem>.topology.json` is applied.
 */
export function editorAfterTopologyWrite(
  editorContent: string,
  disk: { content: string; mtimeMs: number; hash: string },
  diagramPath: string,
): { content: string; baseline: { mtimeMs: number; hash: string } } {
  const recorded = readTopologyPath(disk.content);
  const canonical = canonicalTopologyFile(diagramPath);
  const key = recorded === canonical ? canonical : null;
  return {
    content: replaceTopologyPath(editorContent, key),
    baseline: { mtimeMs: disk.mtimeMs, hash: disk.hash },
  };
}
