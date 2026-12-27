import { useState } from "react";

/** A command with a Copy button. */
export function CommandBlock({ title, command }: { title: string; command: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  return (
    <div className="update-command">
      <div className="update-command-head">
        <span>{title}</span>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(command).then(() => setState("copied"), () => setState("failed"));
            if (!navigator.clipboard) setState("failed");
          }}
        >
          {state === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      <pre tabIndex={0} aria-label={`${title} command`}><code>{command}</code></pre>
      <span className="sr-only" role="status">{state === "copied" ? "Copied" : ""}</span>
      {state === "failed" ? <p className="update-error" role="alert">Could not copy. Select the command and copy it yourself.</p> : null}
    </div>
  );
}
