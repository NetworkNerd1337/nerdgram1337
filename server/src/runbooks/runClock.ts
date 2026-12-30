/**
 * Times on a runbook's clock. Every time in a runbook is plain text without a
 * zone. When the runbook's Time zone is one that this computer knows, the text
 * is read in that zone, so a duration is right across a daylight saving change.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/** Minutes since 1970-01-01 for `YYYY-MM-DD` or `YYYY-MM-DD HH:MM`, or null when it is not a real date and time. */
export function isoMinutes(value: string, allowTime = true): number | null {
  const trimmed = value.trim();
  const match = (allowTime ? ISO_DATE_TIME : ISO_DATE).exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] === undefined ? 0 : Number(match[4]);
  const minute = match[5] === undefined ? 0 : Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const time = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(time);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Math.floor(time / 60_000);
}

const formats = new Map<string, Intl.DateTimeFormat | null>();

function formatFor(timeZone: string): Intl.DateTimeFormat | null {
  const known = formats.get(timeZone);
  if (known !== undefined) return known;
  let format: Intl.DateTimeFormat | null = null;
  try {
    format = new Intl.DateTimeFormat("en-US", {
      ...(timeZone ? { timeZone } : {}),
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    // Not a zone name, such as "Eastern" or "Local".
  }
  // A person can type anything here. Only real names are worth keeping.
  if (format || formats.size < 200) formats.set(timeZone, format);
  return format;
}

/** The runbook's Time zone when it is a zone name such as `UTC` or `America/New_York`, or blank. */
export function knownTimeZone(value: string): string {
  const zone = value.trim();
  return zone && formatFor(zone) ? zone : "";
}

/** `YYYY-MM-DD HH:MM` for a moment, in a zone. A blank zone is this computer's own time. */
export function clockText(at: Date, timeZone = ""): string {
  const format = formatFor(timeZone) ?? formatFor("")!;
  const parts = new Map(format.formatToParts(at).map((part) => [part.type, part.value]));
  return `${parts.get("year")!.padStart(4, "0")}-${parts.get("month")}-${parts.get("day")} ${parts.get("hour")}:${parts.get("minute")}`;
}

/**
 * The moments, in minutes, when a zone's clock shows this time, first to last.
 * There are two in the hour that repeats when daylight saving ends. A time
 * the clock skips is read as if it had not been skipped.
 */
function moments(value: string, zone: string): number[] {
  const wall = isoMinutes(value);
  if (wall === null) return [];
  if (!zone) return [wall];
  const offsetAt = (minute: number) => isoMinutes(clockText(new Date(minute * 60_000), zone))! - minute;
  // Zones are at most 14 hours from UTC, so a day either side holds both offsets.
  const offsets = [...new Set([offsetAt(wall - 1440), offsetAt(wall + 1440)])];
  const exact = offsets.map((offset) => wall - offset).filter((minute) => minute + offsetAt(minute) === wall);
  return exact.length > 0 ? exact.sort((a, b) => a - b) : [wall - offsets[0]!];
}

/**
 * Minutes from one time to another, negative when the second is earlier, or
 * null when either is not a time.
 */
export function minutesBetween(start: string, end: string, timeZone: string): number | null {
  const zone = knownTimeZone(timeZone);
  const from = moments(start, zone)[0];
  const ends = moments(end, zone);
  if (from === undefined || ends.length === 0) return null;
  return (ends.find((minute) => minute >= from) ?? ends[ends.length - 1]!) - from;
}
