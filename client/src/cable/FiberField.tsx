import { useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

/**
 * A fiber field keeps keystrokes local and saves on blur or Enter, the way the
 * schedule cells do. A multi-line field saves on blur or Ctrl+Enter.
 */
export function FiberText({
  label,
  value,
  readOnly,
  onCommit,
  multiline = false,
  inputMode,
  list,
  placeholder,
  hideLabel = false,
  className,
}: {
  label: string;
  value: string;
  readOnly: boolean;
  onCommit: (value: string) => void;
  multiline?: boolean;
  inputMode?: "numeric" | "decimal" | "text";
  list?: string;
  placeholder?: string;
  /** In a table cell the column header names the field, so the label is for screen readers only. */
  hideLabel?: boolean;
  className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(value);
  if (!focused && text !== value) setText(value);
  const commit = (next: string) => {
    if (readOnly || next === value) return;
    onCommit(next);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return;
    if (multiline && !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    commit(event.currentTarget.value);
  };
  const shared = {
    value: text,
    readOnly,
    placeholder,
    onChange: (event: { target: { value: string } }) => {
      if (!readOnly) setText(event.target.value);
    },
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      commit(text);
    },
    onKeyDown,
  };
  const control = multiline ? (
    <textarea {...shared} rows={Math.min(4, Math.max(1, text.split("\n").length))} aria-label={hideLabel ? label : undefined} />
  ) : (
    <input {...shared} inputMode={inputMode} list={list} aria-label={hideLabel ? label : undefined} />
  );
  if (hideLabel) return control;
  return (
    <label className={className}>
      {label}
      {control}
    </label>
  );
}

/** A choice list that saves as soon as it changes. A value outside the choices stays shown. */
export function FiberSelect({
  label,
  value,
  choices,
  readOnly,
  onCommit,
  blankLabel = "—",
  hideLabel = false,
}: {
  label: string;
  value: string;
  choices: readonly string[];
  readOnly: boolean;
  onCommit: (value: string) => void;
  blankLabel?: string;
  hideLabel?: boolean;
}) {
  const options = value && !choices.includes(value) ? [...choices, value] : choices;
  const control = (
    <select
      value={value}
      disabled={readOnly}
      aria-label={hideLabel ? label : undefined}
      onChange={(event) => onCommit(event.target.value)}
    >
      <option value="">{blankLabel}</option>
      {options.map((choice) => (
        <option key={choice} value={choice}>
          {choice}
        </option>
      ))}
    </select>
  );
  if (hideLabel) return control;
  return (
    <label>
      {label}
      {control}
    </label>
  );
}

/** A fiber or tube color chip: the TIA-598 color with an outline that shows on any theme. */
export function FiberSwatch({ hex, tracer, name }: { hex: string; tracer: string; name: string }) {
  return (
    <span className="fiber-color">
      <span
        className="fiber-swatch"
        aria-hidden="true"
        style={{
          background: tracer ? `repeating-linear-gradient(135deg, ${hex} 0 4px, ${tracer} 4px 6px)` : hex,
        }}
      />
      {name}
    </span>
  );
}
