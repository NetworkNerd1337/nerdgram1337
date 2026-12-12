import { describe, expect, it } from "vitest";
import { formatCount, formatDateTime, formatTime, relativeAgo } from "../src/lib/formatTime";
import { remoteLockAlert, remoteLockSentence } from "../src/lib/editorLock";

const OPENED = "2026-11-15T20:42:00.000Z";

describe("formatTime", () => {
  it("uses the default locale and the requested time zone", () => {
    const options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" };
    expect(formatTime(OPENED, options)).toBe(new Intl.DateTimeFormat(undefined, options).format(new Date(OPENED)));
    const utc = formatTime(OPENED, options);
    const eastern = formatTime(OPENED, { ...options, timeZone: "America/New_York" });
    expect(utc).toContain("20:42");
    expect(eastern).toContain("15:42");
    expect(utc).not.toBe(eastern);
  });

  it("phrases a check time relative to now and keeps singular minutes", () => {
    const now = Date.parse("2026-12-12T18:00:00.000Z");
    expect(relativeAgo(now, now - 5 * 60_000, "Checked")).toBe("Checked 5 minutes ago");
    expect(relativeAgo(now, now - 60_000, "Checked")).toBe("Checked 1 minute ago");
    expect(relativeAgo(now, now - 3_000, "Checked")).toBe("Checked just now");
  });

  it("formats a count with the default locale", () => {
    expect(formatCount(1001)).toBe(new Intl.NumberFormat(undefined).format(1001));
    expect(formatCount(200)).toBe(new Intl.NumberFormat(undefined).format(200));
  });

  it("puts the browser-local time in the other-instance lock message", () => {
    const remote = remoteLockAlert("Network Core", {
      sameInstance: false,
      instanceName: "Ryan's laptop",
      hostname: "RYAN-LAPTOP",
      acquiredAt: OPENED,
      heartbeatAt: OPENED,
      staleAfterMs: 90_000,
      instanceId: "other",
    });
    const since = formatDateTime(OPENED);
    expect(remote?.acquiredAt).toBe(OPENED);
    expect(remote?.since).toBe(since);
    expect(remoteLockSentence(remote!)).toBe(
      `Network Core is open on Ryan's laptop (RYAN-LAPTOP) since ${since}. Try again when it's closed.`,
    );
  });

  it("formats 24-hour, 12-hour, and ISO in a fixed time zone", () => {
    const zone = "America/New_York";
    const afternoon = "2026-11-29T19:05:00.000Z";
    expect(formatDateTime(afternoon, { format: "hour24", timeZone: zone })).toBe("29 Nov 2026, 14:05");
    expect(formatDateTime(afternoon, { format: "hour12", timeZone: zone })).toBe("Nov 29, 2026, 2:05 PM");
    expect(formatDateTime(afternoon, { format: "iso", timeZone: zone })).toBe("2026-11-29 14:05");
    expect(formatDateTime(afternoon, { format: "locale", timeZone: zone })).toBe(
      new Date(afternoon).toLocaleString(undefined, { timeZone: zone }),
    );

    const noon = "2026-11-29T17:00:00.000Z";
    const midnight = "2026-11-29T05:00:00.000Z";
    expect(formatDateTime(noon, { format: "hour12", timeZone: zone })).toBe("Nov 29, 2026, 12:00 PM");
    expect(formatDateTime(midnight, { format: "hour12", timeZone: zone })).toBe("Nov 29, 2026, 12:00 AM");
    expect(formatDateTime(midnight, { format: "hour24", timeZone: zone })).toBe("29 Nov 2026, 00:00");
    expect(formatDateTime(midnight, { format: "iso", timeZone: zone })).toBe("2026-11-29 00:00");
  });
});
