/**
 * Config explorer map-pane width, stored in this browser only.
 * The sidebar and the editor/preview split use different keys.
 */

export const CONFIG_SPLIT_KEY = "nerdgram.configMapWidth";
export const DEFAULT_CONFIG_MAP_PX = 720;
export const CONFIG_MAP_MIN_PX = 240;
export const CONFIG_DETAIL_MIN_PX = 220;
export const CONFIG_SPLIT_DIVIDER_PX = 8;
export const CONFIG_SPLIT_STEP = 16;

export function clampConfigMapWidth(width: number, available: number): number {
  const room = Number.isFinite(available) ? Math.max(0, available - CONFIG_SPLIT_DIVIDER_PX) : 0;
  if (room <= CONFIG_MAP_MIN_PX + CONFIG_DETAIL_MIN_PX) {
    if (room <= 0) return CONFIG_MAP_MIN_PX;
    return Math.round((room * CONFIG_MAP_MIN_PX) / (CONFIG_MAP_MIN_PX + CONFIG_DETAIL_MIN_PX));
  }
  const max = room - CONFIG_DETAIL_MIN_PX;
  const raw = Number.isFinite(width) ? width : DEFAULT_CONFIG_MAP_PX;
  return Math.min(max, Math.max(CONFIG_MAP_MIN_PX, raw));
}

export function readConfigMapWidth(storage: { getItem(key: string): string | null } | null): number {
  try {
    const raw = storage?.getItem(CONFIG_SPLIT_KEY);
    if (raw == null || raw.trim() === "") return DEFAULT_CONFIG_MAP_PX;
    const value = Number(raw);
    return Number.isFinite(value) ? value : DEFAULT_CONFIG_MAP_PX;
  } catch {
    return DEFAULT_CONFIG_MAP_PX;
  }
}

export function writeConfigMapWidth(storage: { setItem(key: string, value: string): void } | null, width: number): void {
  if (!Number.isFinite(width)) return;
  try {
    storage?.setItem(CONFIG_SPLIT_KEY, String(Math.round(width)));
  } catch {
    // The width still applies for this view when storage is blocked.
  }
}
