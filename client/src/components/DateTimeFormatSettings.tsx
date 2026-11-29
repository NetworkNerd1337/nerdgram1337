import { SettingsCard } from "./SettingsCard";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { formatDateTime, writeDateTimeFormat, type DateTimeFormat } from "../lib/formatTime";

const CHOICES: { id: DateTimeFormat; label: string; detail: string }[] = [
  {
    id: "locale",
    label: "Browser default",
    detail: "This browser's own date and time, in its time zone. This is the default.",
  },
  { id: "hour24", label: "24-hour", detail: "For example, 29 Nov 2026, 14:05." },
  { id: "hour12", label: "12-hour", detail: "For example, Nov 29, 2026, 2:05 PM." },
  { id: "iso", label: "ISO", detail: "For example, 2026-11-29 14:05." },
];

const LABELS: Record<DateTimeFormat, string> = {
  locale: "Browser default",
  hour24: "24-hour",
  hour12: "12-hour",
  iso: "ISO",
};

export function DateTimeFormatSettings() {
  const format = useDateTimeFormat();

  return (
    <SettingsCard id="date-time" title="Date and time format" summary={LABELS[format]}>
      <p>
        History, compare, trash, Diagram health, GitHub sync, automation tokens, the syntax
        reference, and editor locks use this choice. It is saved in this browser. It is not stored
        on the server. Every choice uses this browser's time zone. Changing it updates the times
        already on screen.
      </p>
      <p data-testid="date-time-sample">Right now that looks like {formatDateTime(new Date(), { format })}.</p>
      <fieldset className="appearance-choices">
        <legend className="sr-only">Date and time format</legend>
        {CHOICES.map((choice) => (
          <label key={choice.id} className="sync-check">
            <input
              type="radio"
              name="date-time-format"
              value={choice.id}
              checked={format === choice.id}
              onChange={() => writeDateTimeFormat(choice.id)}
            />
            <span>
              <strong>{choice.label}.</strong> {choice.detail}
            </span>
          </label>
        ))}
      </fieldset>
    </SettingsCard>
  );
}
