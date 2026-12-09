import { useLayoutEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  collapseBreadcrumb,
  editorBreadcrumb,
  fullBreadcrumbTitle,
  type BreadcrumbItem,
} from "../lib/editorBreadcrumb";

const PHONE_BREADCRUMB = "(max-width: 480px)";

/** Room for the wide trail on the title's own row, beside the brand and the pill. */
function wideTrailFits(slot: HTMLElement): boolean {
  const probe = slot.querySelector<HTMLElement>(".breadcrumb-measure .breadcrumb");
  const header = slot.closest<HTMLElement>(".editor-top");
  const title = slot.closest<HTMLElement>(".editor-top-title");
  if (!probe || !header || !title) return true;
  const extras = [...title.children].filter((child) => child !== slot);
  const gap = Number.parseFloat(getComputedStyle(title).columnGap || getComputedStyle(title).gap) || 0;
  const used = extras.reduce((sum, child) => sum + child.getBoundingClientRect().width, 0);
  const style = getComputedStyle(header);
  const pad = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  const available = header.clientWidth - pad - used - gap * extras.length;
  return probe.scrollWidth <= available + 1;
}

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
  const slotRef = useRef<HTMLDivElement>(null);
  const split =
    wide.length !== phone.length ||
    wide.some((item, index) => itemKey(item, index) !== itemKey(phone[index] as BreadcrumbItem, index));
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    const apply = () => {
      const phoneWidth = window.matchMedia(PHONE_BREADCRUMB).matches;
      if (split) slot.classList.toggle("is-tight", phoneWidth || !wideTrailFits(slot));
      else slot.classList.remove("is-tight");
      const file = [...slot.querySelectorAll<HTMLElement>(".breadcrumb-current")].find(
        (el) => !el.closest(".breadcrumb-measure") && [...el.getClientRects()].some((rect) => rect.height > 0),
      );
      if (file) {
        const cap = 19 * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
        slot.classList.toggle("is-long-name", file.scrollWidth > cap + 1);
        const folder = [...file.closest(".breadcrumb")?.querySelectorAll("a") ?? []].find(
          (link) => !link.closest(".breadcrumb-part:first-child"),
        );
        slot.classList.toggle("is-long-file", folder !== undefined && file.scrollWidth > folder.scrollWidth + 1);
      }
    };
    apply();
    const header = slot.closest(".editor-top") ?? slot;
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    const media = window.matchMedia(PHONE_BREADCRUMB);
    media.addEventListener("change", apply);
    void document.fonts?.ready.then(() => apply());
    return () => {
      observer.disconnect();
      media.removeEventListener("change", apply);
    };
  }, [split, filePath, templateName, templateCategory]);
  useLayoutEffect(() => {
    if (!renaming) return;
    const inputs = [...slotRef.current?.querySelectorAll<HTMLInputElement>(".breadcrumb-rename input") ?? []].filter(
      (candidate) => !candidate.closest(".breadcrumb-measure"),
    );
    const visible = inputs.find((candidate) =>
      [...candidate.getClientRects()].some((rect) => rect.width > 0 && rect.height > 0),
    );
    (visible ?? inputs[0])?.focus();
  }, [renaming]);
  const trail = (items: BreadcrumbItem[], className: string, interactive: boolean) => (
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
            ) : !interactive ? (
              <span className="breadcrumb-current">{item.label}</span>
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
  return (
    <div className={split ? "breadcrumb-slot is-split" : "breadcrumb-slot"} ref={slotRef}>
      {split ? <div className="breadcrumb-measure" aria-hidden="true">{trail(wide, "breadcrumb", false)}</div> : null}
      {split ? trail(phone, "breadcrumb breadcrumb-narrow", true) : null}
      {trail(wide, split ? "breadcrumb breadcrumb-wide" : "breadcrumb", true)}
    </div>
  );
}
