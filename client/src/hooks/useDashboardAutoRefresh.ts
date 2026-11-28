import { useCallback, useEffect, useRef, useState } from "react";
import {
  backoffMs,
  readStoredChoice,
  refreshDecision,
  refreshIntervalMs,
  writeStoredChoice,
  type RefreshChoice,
} from "../lib/dashboardRefresh";

type Blocked = {
  dialogOpen: boolean;
  renameOpen: boolean;
  dragActive: boolean;
  bulkBusy: boolean;
};

/**
 * Polls the dashboard list. The timer exists only while `active` is true,
 * which is the mounted dashboard. Off, a hidden tab, and a busy dashboard
 * do not start a second request.
 */
export function useDashboardAutoRefresh(options: {
  active: boolean;
  blocked: () => Blocked;
  refresh: () => Promise<void>;
}) {
  const { active, blocked, refresh } = options;
  const blockedRef = useRef(blocked);
  const refreshRef = useRef(refresh);
  useEffect(() => {
    blockedRef.current = blocked;
    refreshRef.current = refresh;
  });
  const [choice, setChoiceState] = useState<RefreshChoice>(() => readStoredChoice(browserStore()));
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const setChoice = useCallback((next: RefreshChoice) => {
    setChoiceState(next);
    writeStoredChoice(browserStore(), next);
    if (next === "off") setNote(null);
  }, []);

  useEffect(() => {
    if (!active) return;
    const interval = refreshIntervalMs(choice);
    if (interval === 0) return;

    let cancelled = false;
    let inFlight = false;
    let failures = 0;
    let timer = 0;

    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void tick(), delay);
    };

    const tick = async () => {
      if (cancelled) return;
      const block = blockedRef.current();
      const decision = refreshDecision(choice, {
        mounted: true,
        hidden: document.hidden,
        inFlight,
        ...block,
      });
      if (decision !== "run") {
        if (decision === "skip") schedule(interval);
        return;
      }
      if (inFlight) return;
      inFlight = true;
      try {
        await refreshRef.current();
        if (cancelled) return;
        failures = 0;
        setUpdatedAt(Date.now());
        setNote(null);
        schedule(interval);
      } catch {
        if (cancelled) return;
        failures += 1;
        setNote("Couldn't refresh the list. Trying again shortly.");
        schedule(backoffMs(interval, failures));
      } finally {
        inFlight = false;
      }
    };

    const onVisible = () => {
      if (document.hidden || cancelled) return;
      window.clearTimeout(timer);
      void tick();
    };

    schedule(interval);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, choice]);

  return { choice, setChoice, updatedAt, note };
}

function browserStore(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
