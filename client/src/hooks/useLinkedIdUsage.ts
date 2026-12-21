import { useCallback } from "react";
import type { LinkedIdKind } from "../../../server/src/linkedIdUsage.ts";
import { api } from "../api";
import { useDocumentUsage } from "./useDocumentUsage";

/** Where a cable map's or circuit inventory's IDs are used. See {@link useDocumentUsage}. */
export function useLinkedIdUsage(kind: LinkedIdKind, path: string) {
  const read = useCallback((target: string) => api.linkedIdUsage(kind, target), [kind]);
  return useDocumentUsage(read, path);
}
