import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { ToastItem } from "../components/ToastStack";
import { isTextField, pushToastList, runUndo, undoSummary, type UndoStep } from "../lib/dashboardUndo";
import { basename, joinPath } from "../lib/paths";
import { noteRecentMove } from "../lib/recent";

/** Undo notices for rename, move, tag, and delete, with Ctrl+Z or Cmd+Z for the newest one. */
export function useUndoToasts({
  onSummary,
  onUndone,
  onMoved,
}: {
  onSummary: (summary: string) => void;
  onUndone: () => void | Promise<void>;
  /** An undo put a file or folder back at `to`. Runs before `onUndone`. */
  onMoved?: (from: string, to: string) => void;
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);
  const handlers = useRef({ onSummary, onUndone, onMoved });
  useEffect(() => {
    handlers.current = { onSummary, onUndone, onMoved };
  });

  const replaceToasts = useCallback((recipe: (current: ToastItem[]) => ToastItem[]) => {
    setToasts((current) => {
      const next = recipe(current);
      toastsRef.current = next;
      return next;
    });
  }, []);
  const dismissToast = useCallback(
    (id: string) => replaceToasts((current) => current.filter((item) => item.id !== id)),
    [replaceToasts],
  );

  const pushToast = useCallback(
    (message: string, undo?: (id: string) => void) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      replaceToasts((current) => pushToastList(current, { id, message, onUndo: undo ? () => undo(id) : undefined }));
    },
    [replaceToasts],
  );

  const performUndo = useCallback(
    async (id: string, steps: UndoStep[]) => {
      dismissToast(id);
      const results = await runUndo(steps, {
        restoreTrash: (trashId) => api.restoreTrash(trashId),
        move: (path, folder, updateLinks) => api.move(path, folder, updateLinks),
        rename: (from, to, updateLinks) => api.rename(from, to, updateLinks),
        readFile: (path) => api.readFile(path),
        writeFile: (path, content, options) => api.writeFile(path, content, options),
        readCableMap: async (path) => {
          const file = await api.readCableMap(path);
          return { hash: file.hash, document: file.document };
        },
        writeCableMap: (path, document, options) =>
          api.writeCableMap(path, { ...document } as Parameters<typeof api.writeCableMap>[1], options),
        readCircuitInventory: async (path) => {
          const file = await api.readCircuitInventory(path);
          return { hash: file.hash, document: file.document };
        },
        writeCircuitInventory: (path, document, options) =>
          api.writeCircuitInventory(path, { ...document } as Parameters<typeof api.writeCircuitInventory>[1], options),
        readRunbook: async (path) => {
          const file = await api.readRunbook(path);
          return { hash: file.hash, document: file.document };
        },
        writeRunbook: (path, document, options) =>
          api.writeRunbook(path, { ...document } as Parameters<typeof api.writeRunbook>[1], options),
        readRackElevation: async (path) => {
          const file = await api.readRackElevation(path);
          return { hash: file.hash, document: file.document };
        },
        writeRackElevation: (path, document, options) =>
          api.writeRackElevation(path, { ...document } as Parameters<typeof api.writeRackElevation>[1], options),
        readIpPlan: async (path) => {
          const file = await api.readIpPlan(path);
          return { hash: file.hash, document: file.document };
        },
        writeIpPlan: (path, document, options) =>
          api.writeIpPlan(path, { ...document } as Parameters<typeof api.writeIpPlan>[1], options),
        readSite: async (path) => {
          const file = await api.readSite(path);
          return { hash: file.hash, document: file.document };
        },
        writeSite: (path, document, options) =>
          api.writeSite(path, { ...document } as Parameters<typeof api.writeSite>[1], options),
      });
      // runUndo works from the last step to the first.
      [...steps].reverse().forEach((step, index) => {
        if (!results[index]?.ok || (step.op !== "move" && step.op !== "rename")) return;
        const to = step.op === "rename" ? step.to : joinPath(step.folder, basename(step.path));
        noteRecentMove(step.path, to, true);
        handlers.current.onMoved?.(step.path, to);
      });
      const summary = undoSummary(results);
      if (summary) handlers.current.onSummary(summary);
      await handlers.current.onUndone();
    },
    [dismissToast],
  );

  const offerUndo = useCallback(
    (message: string, steps: readonly UndoStep[]) => {
      if (steps.length === 0) return;
      const copy = [...steps];
      pushToast(message, (id) => void performUndo(id, copy));
    },
    [performUndo, pushToast],
  );
  const notify = useCallback((message: string) => pushToast(message), [pushToast]);
  const undoLatest = useCallback(() => toastsRef.current[0]?.onUndo?.(), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.shiftKey || event.defaultPrevented) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      if (isTextField(event.target)) return;
      if (!toastsRef.current[0]?.onUndo) return;
      event.preventDefault();
      undoLatest();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoLatest]);

  return { toasts, dismissToast, offerUndo, notify, undoLatest };
}
