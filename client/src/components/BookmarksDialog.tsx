import type { BookmarkState } from "../lib/bookmarks";
import { BookmarksSection } from "./BookmarksSection";
import { Modal } from "./Modal";

type BookmarksDialogProps = {
  bookmarks: BookmarkState;
  knownPaths: ReadonlySet<string>;
  onChange: (next: BookmarkState) => void;
  onClose: () => void;
};

/** Room dialog for the Bookmarks workspace entry. Reuses BookmarksSection so the
 *  dialog, the sidebar count, and Settings -> Bookmarks always show the same list. */
export function BookmarksDialog({ bookmarks, knownPaths, onChange, onClose }: BookmarksDialogProps) {
  return (
    <Modal
      title="Bookmarks"
      onClose={onClose}
      className="wide bookmarks-dialog"
      confirmLabel="Close"
      showCancel={false}
      onConfirm={onClose}
    >
      <BookmarksSection state={bookmarks} knownPaths={knownPaths} onChange={onChange} dialog />
    </Modal>
  );
}
