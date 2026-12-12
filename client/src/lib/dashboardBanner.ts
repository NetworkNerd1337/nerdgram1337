/** Dashboard notices. Warnings and info clear on an auto-refresh tick. Errors stay. */

export type NoticeTone = "warning" | "info" | "error";

export type DashboardNotice = {
  text: string;
  tone: NoticeTone;
  /** False for a failure the user still has to deal with. */
  graceful: boolean;
};

export function replaceNotice(next: DashboardNotice): DashboardNotice {
  return next;
}

/**
 * A completed auto-refresh tick clears graceful notices when an interval is on.
 * Off, a skipped tick, and a blocking error leave the notice in place.
 */
export function noticeAfterTick(
  notice: DashboardNotice | null,
  options: { refreshOn: boolean; ran: boolean },
): DashboardNotice | null {
  if (!notice || !options.ran || !options.refreshOn) return notice;
  if (!notice.graceful || notice.tone === "error") return notice;
  return null;
}
