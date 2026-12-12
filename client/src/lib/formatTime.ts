/**
 * Dates, times, and counts for the page.
 *
 * Date and time format is stored in this browser. Browser default uses
 * `toLocaleString` with the browser locale and time zone. The other choices
 * keep a fixed shape and still use the browser's time zone. There is no
 * server setting and no extra dependency.
 */

export const DATE_TIME_FORMAT_KEY = "nerdgram.dateTimeFormat";

export const DATE_TIME_FORMAT_EVENT = "nerdgram-date-time-format";

export type DateTimeFormat = "locale" | "hour24" | "hour12" | "iso";

const TIME_OPTIONS: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function isDateTimeFormat(value: unknown): value is DateTimeFormat {
  return value === "locale" || value === "hour24" || value === "hour12" || value === "iso";
}

export function readDateTimeFormat(): DateTimeFormat {
  try {
    if (typeof localStorage === "undefined") return "locale";
    const raw = localStorage.getItem(DATE_TIME_FORMAT_KEY);
    return isDateTimeFormat(raw) ? raw : "locale";
  } catch {
    return "locale";
  }
}

export function writeDateTimeFormat(format: DateTimeFormat): void {
  try {
    localStorage.setItem(DATE_TIME_FORMAT_KEY, format);
  } catch {
    // The choice still applies for this view when storage is blocked.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DATE_TIME_FORMAT_EVENT));
}

function asDate(value: string | number | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function clockParts(date: Date, timeZone?: string): { year: string; month: string; day: string; hour: number; minute: string } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  let hour = Number(map.hour);
  if (!Number.isFinite(hour)) hour = 0;
  if (hour === 24) hour = 0;
  return {
    year: map.year ?? "",
    month: map.month ?? "",
    day: map.day ?? "",
    hour,
    minute: pad(Number(map.minute) || 0),
  };
}

export type FormatDateTimeOptions = {
  /** Omit to use the choice saved in this browser. */
  format?: DateTimeFormat;
  /** Omit to use the browser's time zone. Tests pass a fixed zone. */
  timeZone?: string;
};

/** Date and time for history, locks, trash, health, sync, tokens, and the reference. */
export function formatDateTime(value: string | number | Date, options: FormatDateTimeOptions = {}): string {
  const date = asDate(value);
  if (!date) return typeof value === "string" ? value : "";
  const format = options.format ?? readDateTimeFormat();
  if (format === "locale") {
    return date.toLocaleString(undefined, options.timeZone ? { timeZone: options.timeZone } : undefined);
  }
  const parts = clockParts(date, options.timeZone);
  if (format === "iso") return `${parts.year}-${parts.month}-${parts.day} ${pad(parts.hour)}:${parts.minute}`;
  const month = MONTHS[Number(parts.month) - 1] ?? parts.month;
  const day = String(Number(parts.day) || 0);
  if (format === "hour24") return `${day} ${month} ${parts.year}, ${pad(parts.hour)}:${parts.minute}`;
  const hour12 = parts.hour % 12 || 12;
  const suffix = parts.hour < 12 ? "AM" : "PM";
  return `${month} ${day}, ${parts.year}, ${hour12}:${parts.minute} ${suffix}`;
}

/**
 * A clock time in the browser's locale. `undefined` is the default locale.
 * Pass `timeZone` when a test needs a fixed zone. Screens that show a date
 * and a time use `formatDateTime`.
 */
export function formatTime(value: string | number | Date, options: Intl.DateTimeFormatOptions = TIME_OPTIONS): string {
  const date = asDate(value);
  if (!date) return typeof value === "string" ? value : "";
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

/**
 * A short relative phrase, such as "Checked 5 minutes ago".
 * The absolute clock time stays on the element's title.
 */
export function relativeAgo(now: number, at: number, verb: string): string {
  const sec = Math.max(0, Math.round((now - at) / 1000));
  if (sec < 45) return `${verb} just now`;
  if (sec < 90) return `${verb} 1 minute ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${verb} ${min} minutes ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${verb} ${hours === 1 ? "1 hour" : `${hours} hours`} ago`;
  const days = Math.round(hours / 24);
  return `${verb} ${days === 1 ? "1 day" : `${days} days`} ago`;
}

/** A count in the browser's locale, such as 1001 or 1,001. */
export function formatCount(value: number): string {
  const count = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return new Intl.NumberFormat(undefined).format(count);
}
