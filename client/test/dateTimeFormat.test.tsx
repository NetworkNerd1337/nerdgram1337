/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DateTimeFormatSettings } from "../src/components/DateTimeFormatSettings";
import { useDateTimeFormat } from "../src/hooks/useDateTimeFormat";
import {
  DATE_TIME_FORMAT_KEY,
  formatDateTime,
  readDateTimeFormat,
  writeDateTimeFormat,
} from "../src/lib/formatTime";

const AFTERNOON = "2026-11-29T19:05:00.000Z";
const ZONE = "UTC";

function Probe() {
  const format = useDateTimeFormat();
  return <output data-testid="date-time-probe">{formatDateTime(AFTERNOON, { format, timeZone: ZONE })}</output>;
}

describe("date and time format setting", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
    localStorage.clear();
  });

  it("keeps the choice in this browser and ignores an unknown value", () => {
    expect(readDateTimeFormat()).toBe("locale");
    writeDateTimeFormat("iso");
    expect(localStorage.getItem(DATE_TIME_FORMAT_KEY)).toBe("iso");
    expect(readDateTimeFormat()).toBe("iso");
    expect(formatDateTime(AFTERNOON, { timeZone: ZONE })).toBe("2026-11-29 19:05");
    localStorage.setItem(DATE_TIME_FORMAT_KEY, "nope");
    expect(readDateTimeFormat()).toBe("locale");
  });

  it("updates a visible time when the setting changes, without a reload", async () => {
    await act(async () => {
      root?.render(
        createElement(
          "div",
          null,
          createElement(DateTimeFormatSettings),
          createElement(Probe),
        ),
      );
    });

    const probe = () => document.querySelector("[data-testid='date-time-probe']")?.textContent;
    expect(probe()).toBe(formatDateTime(AFTERNOON, { format: "locale", timeZone: ZONE }));
    const browser = document.querySelector<HTMLInputElement>("input[name='date-time-format'][value='locale']");
    expect(browser?.checked).toBe(true);

    const iso = document.querySelector<HTMLInputElement>("input[name='date-time-format'][value='iso']");
    if (!iso) throw new Error("ISO choice missing");
    await act(async () => {
      iso.click();
    });
    expect(localStorage.getItem(DATE_TIME_FORMAT_KEY)).toBe("iso");
    expect(iso.checked).toBe(true);
    expect(probe()).toBe("2026-11-29 19:05");

    const hour24 = document.querySelector<HTMLInputElement>("input[name='date-time-format'][value='hour24']");
    if (!hour24) throw new Error("24-hour choice missing");
    await act(async () => {
      hour24.click();
    });
    expect(probe()).toBe("29 Nov 2026, 19:05");

    const hour12 = document.querySelector<HTMLInputElement>("input[name='date-time-format'][value='hour12']");
    if (!hour12) throw new Error("12-hour choice missing");
    await act(async () => {
      hour12.click();
    });
    expect(probe()).toBe("Nov 29, 2026, 7:05 PM");
    expect(document.body.textContent).toContain("29 Nov 2026, 14:05");
    expect(document.body.textContent).toContain("Nov 29, 2026, 2:05 PM");
    expect(document.body.textContent).toContain("2026-11-29 14:05");
  });
});
