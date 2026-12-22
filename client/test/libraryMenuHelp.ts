import { act } from "react";

/** The labels in the open file or folder menu, top to bottom. */
export function menuLabels(): string[] {
  return [...document.querySelectorAll(".library-menu [role='menuitem']")].map((item) => item.textContent ?? "");
}

export function menuItem(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>(".library-menu [role='menuitem']")].find((item) => item.textContent === label);
}

/** Open the ⋮ menu inside `scope`. */
export function openMore(scope: ParentNode | null): void {
  act(() => scope?.querySelector<HTMLButtonElement>(".library-more")?.click());
}

/** Open the ⋮ menu inside `scope` and choose one action. */
export function pickFromMore(label: string, scope: ParentNode | null): void {
  openMore(scope);
  const item = menuItem(label);
  if (!item) throw new Error(`No "${label}" in the menu: ${menuLabels().join(", ")}`);
  act(() => item.click());
}

export function rightClick(target: Element | null, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 40, ...init });
  act(() => void target?.dispatchEvent(event));
  return event;
}
