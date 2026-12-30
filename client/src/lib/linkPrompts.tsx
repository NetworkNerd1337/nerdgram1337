import { createRoot } from "react-dom/client";
import { ApiError } from "../api";
import { AffectedLinksDialog } from "../components/AffectedLinksDialog";
import { isSitePath } from "./sitePaths";

export type LinkPromptText = { title: string; intro: string };

function onlyDiagrams(files: readonly string[]): boolean {
  return files.every((path) => path.toLowerCase().endsWith(".mmd"));
}

/** The question before a rename or move that changes links in other files. `verb` is "Renaming" or "Moving". */
export function updateLinksText(files: readonly string[], verb: "Renaming" | "Moving"): LinkPromptText {
  if (onlyDiagrams(files)) {
    return {
      title: "Update diagram links?",
      intro: `These diagrams in this library have click links that point here. ${verb} updates those links. A diagram that is open in an editor is left unchanged and named afterward.`,
    };
  }
  return {
    title: "Update links?",
    intro: `These files in this library link here. ${verb} updates those links. A file that is open in an editor is left unchanged and named afterward.`,
  };
}

/** The question before a move to the trash that breaks links in other files. */
export function brokenLinksText(files: readonly string[]): LinkPromptText {
  if (onlyDiagrams(files)) {
    return {
      title: "Other diagrams link here",
      intro: "Moving this to the trash leaves a broken link in these diagrams. The editor will warn about each one.",
    };
  }
  if (files.every(isSitePath)) {
    return {
      title: files.length === 1 ? "A site package uses this" : "Site packages use this",
      intro: `Moving this to the trash leaves it missing in ${files.length === 1 ? "this site package" : "these site packages"}. Restoring it at the same place repairs the link.`,
    };
  }
  return {
    title: "Other files link here",
    intro: "Moving this to the trash leaves a broken link in these diagrams and site packages. Each one will show it.",
  };
}

/** The sentence for files that were open and kept their old links. Blank when there are none. */
export function skippedLinksSentence(skipped: readonly string[] | undefined): string {
  if (!skipped?.length) return "";
  return `Left links unchanged in ${skipped.join(", ")} because ${onlyDiagrams(skipped) ? "that diagram" : "that file"} is open in an editor.`;
}

/** List the files and ask. Resolves to false when the person cancels. */
export function askAboutLinks(text: LinkPromptText, files: readonly string[], confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const finish = (ok: boolean) => {
      root.unmount();
      host.remove();
      resolve(ok);
    };
    root.render(<AffectedLinksDialog {...text} files={files} confirmLabel={confirmLabel} onClose={() => finish(false)} onConfirm={() => finish(true)} />);
  });
}

/**
 * Rename or move a file. When other files link it, list them and ask, then run
 * it again with their links updated. Null when the person cancels.
 */
export async function withLinkUpdate<T>(verb: "Renaming" | "Moving", run: (updateLinks: boolean) => Promise<T>): Promise<T | null> {
  try {
    return await run(false);
  } catch (err) {
    if (!(err instanceof ApiError && err.code === "links")) throw err;
    const files = err.files ?? [];
    const ok = await askAboutLinks(updateLinksText(files, verb), files, verb === "Renaming" ? "Rename and update links" : "Move and update links");
    return ok ? run(true) : null;
  }
}

/** Move a file to the trash. When other files link it, list them and ask first. False when the person cancels. */
export async function trashWithLinks(run: (confirmLinks: boolean) => Promise<unknown>): Promise<boolean> {
  try {
    await run(false);
    return true;
  } catch (err) {
    if (!(err instanceof ApiError && err.code === "linked")) throw err;
    const files = err.files ?? [];
    if (!(await askAboutLinks(brokenLinksText(files), files, "Move to trash anyway"))) return false;
    await run(true);
    return true;
  }
}
