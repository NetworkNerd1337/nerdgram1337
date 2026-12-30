import { useCallback, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ProgressDialog, type ProgressState } from "../components/ProgressDialog";
import { nextPaint, workInSlices, type Work } from "../lib/longWork";

/** Work shorter than this shows no dialog. */
const SHOW_AFTER_MS = 400;

export type Progress = {
  signal: AbortSignal;
  /** Name a step. `share` is how much of the whole task is done, when that is known. */
  step: (label: string, share?: number) => void;
  /** Do work that can be measured, in parts, with a percentage. */
  work: <T>(label: string, work: Work<T>) => Promise<T>;
  /** Show the result. The dialog stays up until the page has drawn it. */
  draw: (label: string, show: () => void) => Promise<void>;
};

export type ProgressOutcome<T> = { status: "done"; value: T } | { status: "cancelled" } | { status: "replaced" };

export type RunProgress = <T>(
  title: string,
  task: (progress: Progress) => Promise<T>,
  options?: { now?: boolean; cancellable?: boolean },
) => Promise<ProgressOutcome<T>>;

/**
 * Run long work with a progress dialog. One runs at a time: a new one replaces
 * the last, and leaving the page stops it. An error from the task is thrown.
 * A task that cannot be cancelled always runs to its end.
 */
export function useProgressTask(): RunProgress {
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  return useCallback(async (title, task, options = {}) => {
    current.current?.abort();
    const abort = new AbortController();
    current.current = abort;
    const cancellable = options.cancellable !== false;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      abort.abort();
      close();
    };
    let state: ProgressState = { title, step: title, share: null };
    let root: Root | null = null;
    let host: HTMLElement | null = null;
    let closed = false;
    const render = () => root?.render(<ProgressDialog {...state} onCancel={cancellable ? cancel : undefined} />);
    const open = () => {
      if (closed || root) return;
      host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      render();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      root?.unmount();
      host?.remove();
    };
    const update = (step: string, share: number | null) => {
      state = { title, step, share };
      if (!closed) render();
    };
    const timer = setTimeout(open, options.now ? 0 : SHOW_AFTER_MS);
    abort.signal.addEventListener("abort", close);
    try {
      const value = await task({
        signal: abort.signal,
        step: (label, share) => update(label, share ?? null),
        work: (label, work) => {
          update(label, 0);
          return workInSlices(work, { signal: abort.signal, onProgress: (share) => update(label, share) });
        },
        draw: async (label, show) => {
          update(label, null);
          if (root) await nextPaint();
          abort.signal.throwIfAborted();
          show();
          await nextPaint();
        },
      });
      // A request can finish in the moment between Cancel and its abort.
      if (cancellable && abort.signal.aborted) return { status: cancelled ? "cancelled" : "replaced" };
      return { status: "done", value };
    } catch (error) {
      if (cancellable && abort.signal.aborted) return { status: cancelled ? "cancelled" : "replaced" };
      throw error;
    } finally {
      close();
      if (current.current === abort) current.current = null;
    }
  }, []);
}
