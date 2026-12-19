/**
 * The confirmation for Diagram tools → Write labels into file. General across label kinds,
 * and plain about the trade-off: the labels become text the user maintains by hand.
 */
export const WRITE_LABELS_CONFIRM = {
  title: "Write labels into file",
  message:
    "Save the labels into this diagram's text? The file then shows them on its own, in any Mermaid viewer or wherever it is shared. After this, the labels are plain text: changes to the linked documents no longer update them, so you edit them by hand. Links, layers, and tags stay. To go back, use Undo, or restore the earlier version from Version history.",
  confirmLabel: "Write labels",
} as const;
