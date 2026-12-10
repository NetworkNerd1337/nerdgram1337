/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { act } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { BookmarkState } from "../src/lib/bookmarks";
import { BookmarksDialog } from "../src/components/BookmarksDialog";

function renderBookmarksDialog(bookmarks: BookmarkState, onClose = vi.fn(), onChange = vi.fn()) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={["/"]}>
        <BookmarksDialog bookmarks={bookmarks} knownPaths={new Set()} onChange={onChange} onClose={onClose} />
      </MemoryRouter>
    );
  });
  return { container, onClose, onChange };
}

describe("BookmarksDialog", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("renders the bookmarks section inside the dialog", () => {
    const bookmarks: BookmarkState = { folders: [], items: [] };
    const { container } = renderBookmarksDialog(bookmarks);
    expect(container.textContent).toContain("Bookmarks");
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
    expect(container.querySelector(".sidebar-block-title")?.textContent).toBe("Bookmarks");
  });

  it("calls onClose via Cancel button", () => {
    const bookmarks: BookmarkState = { folders: [], items: [] };
    const onClose = vi.fn();
    const { container } = renderBookmarksDialog(bookmarks, onClose, vi.fn());
    const cancel = [...container.querySelectorAll("button")].find((item) => item.textContent === "Cancel");
    expect(cancel).toBeTruthy();
    act(() => cancel?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
