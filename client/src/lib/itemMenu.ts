import type { MouseEvent, PointerEvent } from "react";
import type { LibraryMenuItem } from "./libraryMenu";
import { openLibraryMenu } from "./libraryMenu";

/** Right-click for things that are not files: table rows, and devices and links in a drawing. */

const TEXT_BOX = "input:not([type='checkbox']), textarea, [contenteditable='true']";
const EDGE = 8;

/** What had the focus when the right button or a finger went down. Both move the focus before the menu event. */
let press: { target: EventTarget; active: Element | null; touch: boolean } | null = null;

/** Remember a press that can end in a menu. Null, or any other press, forgets the last one. */
export function notePress(event: PointerEvent<HTMLElement> | null): void {
  const touch = event?.pointerType === "touch";
  press = event && (touch || event.button === 2 || event.ctrlKey) ? { target: event.target, active: document.activeElement, touch } : null;
}

/** True when this right-click is on selected text, which the browser's menu can copy. */
export function onSelectedText(target: EventTarget): boolean {
  const selection = window.getSelection();
  return Boolean(selection && !selection.isCollapsed && target instanceof Node && selection.containsNode(target, true));
}

/**
 * True when a right-click in a table row belongs to the browser: the cell
 * being typed in, selected text, a link, and any text box on a touch screen.
 * A page cannot always offer its own Paste, so those keep the one that works.
 */
export function browserMenuInRow(event: MouseEvent<HTMLElement>): boolean {
  const target = event.target;
  if (!(target instanceof Element)) return true;
  if (target.closest("a[href]")) return true;
  const box = target.closest(TEXT_BOX);
  if (!box) return onSelectedText(target);
  const before = press?.target === target ? press : null;
  return before ? before.touch || before.active === box : document.activeElement === box;
}

/** Open the menu at the pointer, or on the item when the keyboard reports no position. */
export function openMenuAt(event: MouseEvent<HTMLElement>, title: string, items: readonly LibraryMenuItem[]): void {
  if (items.length === 0) return;
  event.preventDefault();
  event.stopPropagation();
  const item = event.currentTarget;
  const active = document.activeElement;
  const returnFocus = active instanceof HTMLElement && item.contains(active) ? active : item.querySelector<HTMLElement>(".library-more");
  const box = item.getBoundingClientRect();
  const at = event.clientX === 0 && event.clientY === 0 ? { x: box.left + EDGE, y: box.top + EDGE } : { x: event.clientX, y: event.clientY };
  openLibraryMenu({ title, items, at, returnFocus });
}
