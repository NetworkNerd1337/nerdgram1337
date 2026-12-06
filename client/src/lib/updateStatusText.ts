import type { UpdateRelease, UpdateStatus } from "../types";
import { formatVersionLabel } from "./versionLabel";

function runningLabel(status: UpdateStatus): string {
  return formatVersionLabel(status.currentVersion, status.codename);
}

function releaseLabel(release: Pick<UpdateRelease, "version" | "codename">): string {
  return formatVersionLabel(release.version, release.codename);
}

/** Status word next to the version. Null means the check did not confirm latest or a newer release. */
export function versionStatusWord(status: UpdateStatus): "latest" | "upgrade available" | null {
  if (!status.enabled || status.phase === "disabled" || status.error) return null;
  if (status.phase === "ahead" || status.phase === "unknown" || status.phase === "no_release") return null;
  if (status.matchesLatest || status.phase === "current") return "latest";
  if (status.updateAvailable && status.latest && !status.skipped) return "upgrade available";
  return null;
}

/** One plain sentence for About, the banner, and the upgrade panel. */
export function installStatusLine(status: UpdateStatus): string | null {
  const running = runningLabel(status);
  const latest = status.latest ? releaseLabel(status.latest) : null;
  const latestKind = status.latest?.prerelease ? "prerelease" : "release";
  if (status.phase === "disabled") return "Update checks are turned off.";
  if (status.error) {
    const reach = status.error.code === "offline" || status.error.code === "tls";
    return reach
      ? `This install is running ${running}. The update check could not reach GitHub.`
      : `This install is running ${running}. The update check did not finish.`;
  }
  if (status.matchesLatest || status.phase === "current") {
    return `This install is running ${running}, the latest release.`;
  }
  if (status.updateAvailable && latest && !status.skipped) {
    return `This install is running ${running}. The latest ${latestKind} is ${latest}.`;
  }
  if (status.phase === "ahead") {
    return latest
      ? `This install is running ${running}, which is newer than the latest ${latestKind} ${latest}.`
      : `This install is running ${running}, which is newer than the latest stable release.`;
  }
  if (status.phase === "no_release") {
    return `This install is running ${running}. No stable release has been published yet.`;
  }
  if (status.skipped && latest) {
    return `This install is running ${running}. ${latest} is skipped. Reset skipped versions in About to see it again.`;
  }
  if (status.phase === "unknown") {
    return `This install is running ${running}. NerdGram has not checked for a newer release.`;
  }
  return null;
}
