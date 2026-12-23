import { Worker } from "node:worker_threads";
import {
  REFERENCE_WORKER,
  type ReferenceReply,
  type ReferenceRequest,
  type ReferenceSource,
} from "./referenceHtml.js";

/** A docs page takes well under a second. This leaves room for a slow computer. */
export const REFERENCE_PAGE_TIMEOUT_MS = 30_000;
const WORKER_MEMORY_MB = 512;

/** The worker ran out of time or memory. It is gone, so the sync has to stop. */
export class ReferenceConverterStopped extends Error {}

export type ReferenceConverter = {
  discover: (html: string) => Promise<ReferenceSource[] | null>;
  convert: (html: string) => Promise<{ title: string; markdown: string }>;
  close: () => Promise<void>;
};

/**
 * Reads docs pages in a worker thread. The HTML parser, the search, and the
 * Markdown converter can each take a very long time on a crafted page, and
 * they cannot be interrupted on the server's own thread. One page at a time.
 */
export function createReferenceConverter(timeoutMs = REFERENCE_PAGE_TIMEOUT_MS): ReferenceConverter {
  // The source tree runs this file as .ts, and the build as .js.
  const file = import.meta.url.endsWith(".ts") ? "./referenceHtml.ts" : "./referenceHtml.js";
  const worker = new Worker(new URL(file, import.meta.url), {
    workerData: REFERENCE_WORKER,
    resourceLimits: { maxOldGenerationSizeMb: WORKER_MEMORY_MB },
  });
  let stopped: ReferenceConverterStopped | null = null;
  let settle: ((reply: ReferenceReply | ReferenceConverterStopped) => void) | null = null;

  const stop = (message: string) => {
    stopped ??= new ReferenceConverterStopped(message);
    settle?.(stopped);
  };
  worker.on("message", (reply: ReferenceReply) => settle?.(reply));
  worker.on("error", (err) => stop(`The page could not be read (${err instanceof Error ? err.message : String(err)})`));
  worker.on("exit", () => stop("The page could not be read"));

  async function ask(request: ReferenceRequest): Promise<unknown> {
    if (stopped) throw stopped;
    let timer: NodeJS.Timeout | undefined;
    const reply = await new Promise<ReferenceReply | ReferenceConverterStopped>((resolve) => {
      settle = resolve;
      timer = setTimeout(() => {
        stop("The page took too long to read");
        void worker.terminate();
      }, timeoutMs);
      worker.postMessage(request);
    });
    clearTimeout(timer);
    settle = null;
    if (reply instanceof ReferenceConverterStopped) throw reply;
    if ("error" in reply) throw new Error(reply.error);
    return reply.value;
  }

  return {
    discover: (html) => ask({ task: "discover", html }) as Promise<ReferenceSource[] | null>,
    convert: (html) => ask({ task: "convert", html }) as Promise<{ title: string; markdown: string }>,
    close: async () => {
      await worker.terminate();
    },
  };
}
