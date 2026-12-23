import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { attentionBadgeCount } from "../lib/attention";
import { healthByPath } from "../lib/libraryHealth";

type DiagramLintSummary = Awaited<ReturnType<typeof api.diagramLintSummary>>;

/**
 * The diagram-health summary the sidebar badge reads. One request when the
 * library revision changes. A missing or unfinished check stays null, so the
 * badge stays hidden.
 */
export function useDiagramLintSummary(revision: number) {
  const [summary, setSummary] = useState<DiagramLintSummary | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (typeof api.diagramLintSummary !== "function") return;
    void api.diagramLintSummary().then(
      (result) => {
        if (!cancelled) setSummary(result);
      },
      () => {
        if (!cancelled) setSummary(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [revision]);
  const attentionCount =
    summary?.status === "ready" && summary.checked != null
      ? attentionBadgeCount(summary.diagrams) + attentionBadgeCount(summary.documents?.items)
      : null;
  const health = useMemo(() => healthByPath(summary), [summary]);
  return { summary, attentionCount, health };
}
