import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  collapseBreadcrumb,
  editorBreadcrumb,
  fullBreadcrumbTitle,
  type BreadcrumbItem,
} from "../lib/editorBreadcrumb";

function itemKey(item: BreadcrumbItem, index: number): string {
  if ("kind" in item) return `ellipsis-${index}`;
  return `${item.href ?? "file"}:${item.label}`;
}

type EditorBreadcrumbProps = {
  filePath: string;
  /** When set, the trail is Templates / category / name instead of the file path. */
  templateName?: string | null;
  /** Gallery section for a template. Diagram templates stay in User created. */
  templateCategory?: string;
  renaming?: boolean;
  renameValue?: string;
  onRenameValue?: (value: string) => void;
  onStartRename?: () => void;
  onCommitRename?: () => void;
  onCancelRename?: () => void;
  /** Accessible name for the rename field. */
  renameLabel?: string;
};

/** Editor header path. The last segment is the file name, never the front matter title. */
export function EditorBreadcrumb({
  filePath,
  templateName = null,
  templateCategory = "User created",
  renameLabel = "File name",
  renaming = false,
  renameValue = "",
  onRenameValue,
  onStartRename,
  onCommitRename,
  onCancelRename,
}: EditorBreadcrumbProps) {
  const segments = templateName
    ? [
        { label: "Templates", href: "/templates" },
        {
          label: templateCategory,
          href: templateCategory === "Cable maps" ? "/templates?category=Cable%20maps" : "/templates",
        },
        { label: templateName, href: null },
      ]
    : editorBreadcrumb(filePath);
  const wide = collapseBreadcrumb(segments);
  const phone = collapseBreadcrumb(segments, 4, true);
  const full = fullBreadcrumbTitle(segments);
  useEffect(() => {
    if (!renaming) return;
    const visible = [...document.querySelectorAll<HTMLInputElement>(".breadcrumb-rename input")].find(
      (input) => input.getClientRects().length > 0,
    );
    visible?.focus();
  }, [renaming]);
  const trail = (items: BreadcrumbItem[], className: string) => (
    <nav className={className} aria-label="Folder path" title={full}>
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <span className="breadcrumb-part" key={itemKey(item, index)}>
            {index > 0 ? (
              <span className="breadcrumb-sep" aria-hidden="true">
                /
              </span>
            ) : null}
            {"kind" in item ? (
              <span className="breadcrumb-ellipsis" title={item.title} aria-hidden="true">
                …
              </span>
            ) : item.href ? (
              <Link to={item.href}>{item.label}</Link>
            ) : renaming && last ? (
              <form
                className="breadcrumb-rename"
                onSubmit={(event) => {
                  event.preventDefault();
                  onCommitRename?.();
                }}
              >
                <input
                  aria-label={renameLabel}
                  value={renameValue}
                  onChange={(event) => onRenameValue?.(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      onCancelRename?.();
                    }
                  }}
                  onBlur={() => onCommitRename?.()}
                />
              </form>
            ) : (
              <button type="button" className="breadcrumb-current" onClick={() => onStartRename?.()}>
                {item.label}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
  const same = wide.length === phone.length && wide.every((item, index) => itemKey(item, index) === itemKey(phone[index] as BreadcrumbItem, index));
  if (same) return trail(wide, "breadcrumb");
  return (
    <>
      {trail(wide, "breadcrumb breadcrumb-wide")}
      {trail(phone, "breadcrumb breadcrumb-narrow")}
    </>
  );
}
