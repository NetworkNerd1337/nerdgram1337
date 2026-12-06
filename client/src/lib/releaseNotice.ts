import type { UpdateStatus } from "../types";

/** The tag to show beside the notice. Empty when this install is not strictly behind. */
export function releaseNoticeVersion(status: UpdateStatus | null | undefined): string | null {
  if (!status || status.error || status.phase !== "available" || !status.latest) return null;
  const tag = status.latest.tag.trim();
  if (!tag) return null;
  return tag.startsWith("v") ? tag : `v${status.latest.version}`;
}

/** The bottom toast repeats the chip. Hide it while the side pane is showing the notice. */
export function updateToastVisible(status: UpdateStatus | null | undefined, hidden: boolean): boolean {
  if (hidden || releaseNoticeVersion(status)) return false;
  return Boolean(status?.updateAvailable && !status.dismissed && !status.skipped);
}
