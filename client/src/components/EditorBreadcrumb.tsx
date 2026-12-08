import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  collapseBreadcrumb,
  editorBreadcrumb,
  fullBreadcrumbTitle,
  type BreadcrumbItem,
} from "../lib/editorBreadcrumb";

const PHONE_BREADCRUMB = "(max-width: 480px)";

function resetFolderLink(link: HTMLElement) {
  link.style.maxWidth = "";
  const part = link.parentElement;
  if (!(part instanceof HTMLElement)) return;
  part.style.removeProperty("max-width");
  part.style.removeProperty("min-width");
}

function capFolderLink(link: HTMLElement, width: number) {
  const part = link.parentElement;
  const sep = link.previousElementSibling?.getBoundingClientRect().width ?? 0;
  const gap = part instanceof HTMLElement
    ? Number.parseFloat(getComputedStyle(part).columnGap || getComputedStyle(part).gap) || 0
    : 0;
  link.style.maxWidth = `${width}px`;
  if (part instanceof HTMLElement) {
    part.style.minWidth = "0";
    part.style.maxWidth = `${width + sep + gap}px`;
  }
}

/** A long folder may shrink toward 6rem so a short folder and the file name stay whole. */
function fitFolderLinks(slot: HTMLElement) {
  const nav = slot.querySelector<HTMLElement>(":scope > .breadcrumb");
  if (!nav) return;
  const links = [...nav.querySelectorAll<HTMLElement>(".breadcrumb-part:not(:first-child):not(:last-child) a")];
  for (const link of links) resetFolderLink(link);
  const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  for (let pass = 0; pass < 6; pass += 1) {
    const file = nav.querySelector<HTMLElement>(".breadcrumb-part:last-child .breadcrumb-current");
    const fileDeficit = file ? Math.max(0, file.scrollWidth - file.clientWidth) : 0;
    const overflow = Math.max(0, nav.scrollWidth - slot.clientWidth, fileDeficit);
    if (overflow <= 1) return;
    const generous = links.filter((link) => link.clientWidth - root * 6 > 1);
    const donors = generous.length > 0 ? generous : links.filter((link) => link.clientWidth - root * 4 > 1);
    if (donors.length === 0) return;
    const floor = generous.length > 0 ? root * 6 : root * 4;
    const room = donors.reduce((sum, link) => sum + (link.clientWidth - floor), 0);
    const cut = Math.min(overflow, room);
    for (const link of donors) {
      const share = ((link.clientWidth - floor) / room) * cut;
      capFolderLink(link, Math.max(floor, link.clientWidth - share));
    }
  }
}

function phoneBreadcrumb(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(PHONE_BREADCRUMB).matches;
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
  const [tight, setTight] = useState(phoneBreadcrumb);
  const split =
    wide.length !== phone.length ||
    wide.some((item, index) => itemKey(item, index) !== itemKey(phone[index] as BreadcrumbItem, index));
  useEffect(() => {
    const slot = slotRef.current;
    if (!slot || !split) return;
    const media = window.matchMedia(PHONE_BREADCRUMB);
    let alive = true;
    const measure = () => {
      if (!alive) return;
      if (media.matches) {
        setTight(true);
        return;
      }
      const probe = slot.querySelector<HTMLElement>(".breadcrumb-measure .breadcrumb");
      if (!probe) return;
      const next = probe.scrollWidth > slot.clientWidth + 1;
      setTight(next);
      fitFolderLinks(slot);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    media.addEventListener("change", measure);
    void document.fonts?.ready.then(() => measure());
    return () => {
      alive = false;
      observer.disconnect();
      media.removeEventListener("change", measure);
    };
  }, [split, filePath, templateName, templateCategory]);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    fitFolderLinks(slot);
  }, [tight, filePath, templateName, templateCategory]);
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
  return (
    <div className="breadcrumb-slot" ref={slotRef}>
      {split ? <div className="breadcrumb-measure" aria-hidden="true">{trail(wide, "breadcrumb")}</div> : null}
      {trail(split && tight ? phone : wide, "breadcrumb")}
    </div>
  );
}
