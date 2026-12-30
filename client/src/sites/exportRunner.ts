/**
 * The page the server opens in its own browser to export a site package for
 * the API, the CLI, and MCP. It runs the same code as Export in the app. The
 * server answers its requests itself, so the page never reaches the network.
 */
import { normalizeSite } from "../../../server/src/sites/model.ts";
import type { ArchiveFormat } from "../../../server/src/sites/archive.ts";
import { serverSiteFiles } from "./siteFiles";
import { buildSiteExport } from "./siteExport";

type Request = { document: unknown; path: string; format: ArchiveFormat; originals: boolean; companions: boolean; release: string };

type State =
  | { state: "running" }
  | { state: "failed"; message: string }
  | { state: "done"; fileName: string; size: number; problems: { path: string; message: string }[] };

let archive = new Uint8Array(0);
let state: State = { state: "running" };

async function run(request: Request): Promise<State> {
  const document = normalizeSite(request.document);
  if (!document) throw new Error("That site package is not valid.");
  const { format, originals, companions, release } = request;
  const result = await buildSiteExport(document, request.path, serverSiteFiles, { format, originals, companions, release });
  archive = new Uint8Array(await new Blob(result.parts).arrayBuffer());
  return { state: "done", fileName: result.fileName, size: archive.length, problems: result.problems };
}

const runner = {
  start(request: Request): void {
    run(request).then(
      (done) => (state = done),
      (error: unknown) => (state = { state: "failed", message: error instanceof Error ? error.message : "" }),
    );
  },
  state: (): State => state,
  /** One part of the archive as base64, because a page can only hand text back. */
  part(start: number, length: number): string {
    let text = "";
    const bytes = archive.subarray(start, start + length);
    for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return btoa(text);
  },
};

(window as unknown as { nerdgramSiteExport: typeof runner }).nerdgramSiteExport = runner;
