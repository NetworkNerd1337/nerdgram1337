import { useEffect, useId, useState } from "react";
import {
  PLAN_GROUPS,
  withPlanField,
  type IpPlanDocument,
  type PlanFieldSpec,
} from "../../../server/src/ipplans/model.ts";
import { focusRecordField } from "../lib/openAt";

const GROUP_OPEN_KEY = "nerdgram.ipPlanFields.closed";

function readClosed(): string[] {
  try {
    const raw = localStorage.getItem(GROUP_OPEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeClosed(closed: readonly string[]): void {
  try {
    localStorage.setItem(GROUP_OPEN_KEY, JSON.stringify(closed));
  } catch {
    // Private windows can refuse storage. The groups still open and close.
  }
}

/**
 * The plan record: where the plan applies, the blocks it draws from, and the
 * shared services. Each group opens and closes, and the choice is kept for
 * the next plan.
 */
export function IpPlanPlanFields({
  doc,
  readOnly,
  presenting = false,
  openField = "",
  onOpened,
  onChange,
}: {
  doc: IpPlanDocument;
  readOnly: boolean;
  /** Present shows only the fields that have text, with no inputs. */
  presenting?: boolean;
  /** The field a link names. Its group opens, and the field takes focus. */
  openField?: string;
  onOpened?: () => void;
  onChange: (next: IpPlanDocument) => void;
}) {
  const baseId = useId();
  const [closed, setClosed] = useState<string[]>(() => {
    if (presenting) return [];
    const holder = PLAN_GROUPS.find((group) => group.fields.some((spec) => spec.id === openField))?.id;
    return readClosed().filter((id) => id !== holder);
  });

  useEffect(() => {
    if (!openField) return;
    focusRecordField(openField);
    onOpened?.();
  }, [onOpened, openField]);

  if (presenting) {
    const groups = PLAN_GROUPS.map((group) => ({
      ...group,
      fields: group.fields.filter((spec) => doc.fields[spec.id].trim()),
    })).filter((group) => group.fields.length > 0);
    if (groups.length === 0) return <p className="empty-state">The plan record is blank.</p>;
    return (
      <div className="runbook-record is-presenting">
        {groups.map((group) => (
          <section key={group.id} className="runbook-group" aria-labelledby={`${baseId}-${group.id}`}>
            <h3 id={`${baseId}-${group.id}`} className="runbook-group-title">
              {group.label}
            </h3>
            <dl className="runbook-record-list">
              {group.fields.map((spec) => (
                <div key={spec.id} className={spec.multiline ? "runbook-record-item is-wide" : "runbook-record-item"}>
                  <dt>{spec.label}</dt>
                  <dd>{doc.fields[spec.id]}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    );
  }

  const toggle = (id: string) => {
    setClosed((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      writeClosed(next);
      return next;
    });
  };

  return (
    <div className="runbook-record">
      {PLAN_GROUPS.map((group) => {
        const open = !closed.includes(group.id);
        const filled = group.fields.filter((spec) => doc.fields[spec.id].trim()).length;
        const headingId = `${baseId}-${group.id}-head`;
        const panelId = `${baseId}-${group.id}-panel`;
        return (
          <section key={group.id} className="runbook-group" aria-labelledby={headingId}>
            <h3 className="runbook-group-title" id={headingId}>
              <button
                type="button"
                className="runbook-group-toggle"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggle(group.id)}
              >
                <span className="runbook-group-caret" aria-hidden="true">
                  {open ? "▾" : "▸"}
                </span>
                {group.label}
                <span className="runbook-group-count">
                  {filled} of {group.fields.length}
                </span>
              </button>
            </h3>
            {open ? (
              <div className="runbook-group-fields" id={panelId}>
                {group.fields.map((spec) => (
                  <PlanFieldInput
                    key={spec.id}
                    spec={spec}
                    id={`${baseId}-${spec.id}`}
                    value={doc.fields[spec.id]}
                    readOnly={readOnly}
                    onChange={(value) => onChange(withPlanField(doc, spec.id, value))}
                  />
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function PlanFieldInput({
  spec,
  id,
  value,
  readOnly,
  onChange,
}: {
  spec: PlanFieldSpec;
  id: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const placeholder = spec.placeholder;
  const hintId = spec.hint ? `${id}-hint` : undefined;
  return (
    <div className={spec.multiline ? "runbook-field is-wide" : "runbook-field"}>
      <label htmlFor={id}>{spec.label}</label>
      {spec.multiline ? (
        <textarea
          id={id}
          data-record-field={spec.id}
          rows={4}
          value={value}
          readOnly={readOnly}
          placeholder={placeholder}
          aria-describedby={hintId}
          onChange={(event) => {
            if (!readOnly) onChange(event.target.value);
          }}
        />
      ) : (
        <input
          id={id}
          data-record-field={spec.id}
          value={value}
          readOnly={readOnly}
          placeholder={placeholder}
          aria-describedby={hintId}
          onChange={(event) => {
            if (!readOnly) onChange(event.target.value);
          }}
        />
      )}
      {spec.hint ? (
        <p className="ipplan-field-hint" id={hintId}>
          {spec.hint}
        </p>
      ) : null}
    </div>
  );
}
