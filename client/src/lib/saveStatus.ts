export function saveStatusLabel(
  state: "idle" | "saving" | "saved" | "error" | "paused",
  readOnly: boolean,
): string {
  if (readOnly) return "Read-only";
  if (state === "saving") return "Saving…";
  if (state === "saved") return "Saved to disk";
  if (state === "error") return "Save failed";
  if (state === "paused") return "Autosave paused";
  return "";
}
