/** Tell GitHub sync that a library file changed. Sync loads only when this runs, so a store can import it. */
export function noteSync(change: { kind: "content" | "structural"; summary: string }): void {
  void import("./hooks.js")
    .then((mod) => mod.noteLocalChange(change))
    .catch(() => {
      console.error("GitHub sync could not record a local change");
    });
}
