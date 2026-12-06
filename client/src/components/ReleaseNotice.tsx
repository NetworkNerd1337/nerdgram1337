import { useContext } from "react";
import { releaseNoticeVersion } from "../lib/releaseNotice";
import { UpdateContext } from "./updateContext";

/** Small cue at the top of the side pane. Uses the update status About already loaded. */
export function ReleaseNotice() {
  const update = useContext(UpdateContext);
  if (!update) return null;
  const version = releaseNoticeVersion(update.status);
  if (!version) return null;
  const open = () => update.openAbout();
  return (
    <button
      type="button"
      className="release-notice"
      aria-label={`New release available! ${version}. Opens About.`}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        open();
      }}
    >
      <span className="release-notice-title">New release available!</span>
      <span className="release-notice-version">{version}</span>
    </button>
  );
}
