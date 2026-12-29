import type { ReactNode } from "react";

/** An on/off setting that takes effect at once. It is a check box, so the keyboard and screen readers work as usual. */
export function ToggleSwitch({
  checked,
  disabled = false,
  onChange,
  children,
  testId,
  describedBy,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  children: ReactNode;
  testId?: string;
  describedBy?: string;
}) {
  return (
    <label className="toggle-switch">
      <span className="toggle-switch-text">{children}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
