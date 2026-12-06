import { createContext, useContext } from "react";

export type SpyCard = { id: string; top: number };

/**
 * The section in view is the card whose header is closest to, and at or above,
 * a line just under the sticky bar. Tops are visual, so two columns stay in
 * reading order. The first card wins at the top of the page, and the last card
 * wins when the page cannot scroll any further.
 */
export function chooseSpySection(
  cards: readonly SpyCard[],
  probe: number,
  scroll: { top: number; max: number; focus?: string | null },
): string | null {
  if (scroll.focus) return scroll.focus;
  if (cards.length === 0) return null;
  if (scroll.top <= 1) return cards[0]?.id ?? null;
  if (scroll.max > 8 && scroll.top >= scroll.max - 1) return cards[cards.length - 1]?.id ?? null;
  let best: SpyCard | null = null;
  for (const card of cards) {
    if (card.top <= probe + 0.5 && (best == null || card.top >= best.top)) best = card;
  }
  return (best ?? cards[0])?.id ?? null;
}

/** Scroll offset that puts the header on the sticky bar's bottom edge, clamped to the page. */
export function headerScrollTop(input: { scrollTop: number; headerTop: number; barBottom: number; maxScroll: number }): number {
  const desired = input.scrollTop + (input.headerTop - input.barBottom);
  const max = Math.max(0, input.maxScroll);
  return Math.min(max, Math.max(0, desired));
}

export type AlignSample = { headerTop: number; barBottom: number };

/** True once two samples in a row report the same header and bar. */
export function alignSampleSettled(previous: AlignSample | null, next: AlignSample): boolean {
  if (!previous) return false;
  return previous.headerTop === next.headerTop && previous.barBottom === next.barBottom;
}

/** Appearance starts open. Every other card starts collapsed until this browser remembers a choice. */
export function defaultCardOpen(id: string, stored: Record<string, boolean>): boolean {
  if (id in stored) return stored[id] === true;
  return id === "appearance";
}

export type SettingsCardsContextValue = {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  expand: (id: string) => void;
  focus: (id: string) => void;
  pin: (id: string) => void;
  setAll: (ids: readonly string[], open: boolean) => void;
  activeId: string | null;
  activate: (id: string | null) => void;
  spyId: string | null;
  setSpy: (id: string | null) => void;
};

export const SettingsCardsContext = createContext<SettingsCardsContextValue | null>(null);

export function useSettingsCards(): SettingsCardsContextValue | null {
  return useContext(SettingsCardsContext);
}
