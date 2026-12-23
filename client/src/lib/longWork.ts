/**
 * Long text work, split into parts so the page can draw, move a progress bar,
 * and take a click between them.
 */

/** Work that yields the share it has done, from 0 to 1, and returns its result. */
export type Work<T> = Generator<number, T, void>;

/** Text up to this size is read at once. It takes a few hundredths of a second. */
export const SMALL_TEXT = 250_000;

/** Lines to read between looks at the clock. */
export const WORK_STEP = 256;

/** How long one part may hold the page. */
const SLICE_MS = 40;

/** Do all of the work now. */
export function finishWork<T>(work: Work<T>): T {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/** Do the work in parts. Rejects with an AbortError once `signal` is aborted. */
export async function workInSlices<T>(work: Work<T>, options: { signal: AbortSignal; onProgress: (share: number) => void }): Promise<T> {
  options.signal.throwIfAborted();
  let until = performance.now() + SLICE_MS;
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() < until) continue;
    options.onProgress(step.value);
    await new Promise((resolve) => setTimeout(resolve, 0));
    options.signal.throwIfAborted();
    until = performance.now() + SLICE_MS;
  }
}

/** Wait until the browser has drawn. A hidden tab draws nothing, so a timer ends the wait there. */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 250);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(timer);
        resolve();
      }, 0),
    );
  });
}
