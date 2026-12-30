import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { Link } from "react-router-dom";
import { durationMinutes, formatMinutes } from "../../../server/src/runbooks/grid.ts";
import {
  OUTCOME_CHOICES,
  stepLabel,
  stepNumbers,
  withRecordField,
  withStepField,
  type RunbookDocument,
  type RunbookStep,
  type StepField,
} from "../../../server/src/runbooks/model.ts";
import {
  changeMinutes,
  currentStep,
  finishChange,
  finishStep,
  firstRollbackStep,
  isRollbackStep,
  nextStep,
  reopenChange,
  reopenStep,
  rollbackStarted,
  runProgress,
  startChange,
  startStep,
  stepFinished,
  stepMinutes,
  stepRunning,
  unfinishedSteps,
  type StepOutcome,
} from "../../../server/src/runbooks/run.ts";
import { clockText, knownTimeZone, minutesBetween } from "../../../server/src/runbooks/runClock.ts";
import { CommandBlock } from "../components/CommandBlock";
import { Modal } from "../components/Modal";
import { libraryEditHref } from "../lib/circuitPaths";
import { stepTargetDocument } from "../lib/runbookTargets";

const TICK_MS = 15_000;

/** The time now, moved on every few seconds so the header's clock and elapsed time stay right. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function computerZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** A status a person can tell apart without its color. */
function statusOf(step: RunbookStep): { word: string; mark: string; tone: string } {
  const status = step.status.trim().toLowerCase();
  if (status === "done") return { word: "Done", mark: "✓", tone: "done" };
  if (status === "failed") return { word: "Failed", mark: "✕", tone: "failed" };
  if (status === "skipped") return { word: "Skipped", mark: "–", tone: "skipped" };
  if (status === "in progress") return { word: "In progress", mark: "▸", tone: "running" };
  return { word: step.status.trim() || "Not started", mark: "○", tone: "waiting" };
}

/**
 * Follow a change step by step. Each press writes the time and the status
 * into the runbook and saves at once, so the page can be closed, reloaded, or
 * taken over, and carries on from the saved file.
 */
export function RunbookRun({
  doc,
  readOnly,
  targets,
  onChange,
  onPress,
}: {
  doc: RunbookDocument;
  readOnly: boolean;
  targets: readonly string[];
  /** Typing. It saves after a pause, like the other tabs. */
  onChange: (next: RunbookDocument) => void;
  /** A press. It saves at once. */
  onPress: (next: RunbookDocument) => void;
}) {
  const baseId = useId();
  const now = useNow();
  const [chosen, setChosen] = useState("");
  const [finishing, setFinishing] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const failedRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef<"" | "step" | "actions" | "failed">("");
  const numbers = useMemo(() => stepNumbers(doc.steps), [doc.steps]);
  const step = doc.steps.find((item) => item.id === chosen) ?? currentStep(doc);
  const progress = runProgress(doc);
  const running = progress.started && !progress.ended;
  const zone = knownTimeZone(doc.fields.timeZone);
  /** The time on the runbook's clock at the press, not at the last tick. */
  const stamp = () => clockText(new Date(), zone);

  // The pressed button is replaced by the next ones, so focus moves on, and a keyboard and a screen reader follow.
  useEffect(() => {
    const to = moveFocus.current;
    if (!to) return;
    moveFocus.current = "";
    if (to === "step") headingRef.current?.focus();
    else if (to === "failed") failedRef.current?.focus();
    else actionsRef.current?.querySelector("button")?.focus();
  });

  const open = (id: string) => {
    if (id !== step?.id) moveFocus.current = "step";
    setChosen(id);
  };
  const press = (next: RunbookDocument, openId?: string) => {
    const id = openId ?? step?.id ?? "";
    moveFocus.current = id !== step?.id ? "step" : next.steps.find((item) => item.id === id)?.status === "Failed" ? "failed" : "actions";
    setChosen(id);
    onPress(next);
  };
  const finish = (outcome: StepOutcome) => {
    if (!step) return;
    const next = finishStep(doc, step.id, outcome, stamp());
    // A failure stops here and asks. The others open the next step.
    press(next, outcome === "Failed" ? undefined : nextStep(next, step.id)?.id);
  };

  return (
    <div className="runbook-run">
      <section className="runbook-group runbook-run-head" aria-label="Change">
        <RunHeader doc={doc} now={now} zone={zone} />
        <div className="runbook-run-actions">
          {!progress.started ? (
            <button type="button" className="btn btn-primary" disabled={readOnly} onClick={() => onPress(startChange(doc, stamp()))}>
              Start change
            </button>
          ) : running ? (
            <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={() => setFinishing(true)}>
              Finish change
            </button>
          ) : (
            <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={() => onPress(reopenChange(doc))}>
              Reopen change
            </button>
          )}
        </div>
        <ZoneNote doc={doc} now={now} zone={zone} readOnly={readOnly} onPress={onPress} />
      </section>
      {doc.steps.length === 0 || !step ? (
        <p className="empty-state">There are no steps to run. Add them on the Steps tab.</p>
      ) : (
        <div className="runbook-run-body">
          <nav className="runbook-group runbook-run-list" aria-label="Steps">
            <RunList doc={doc} numbers={numbers} rollback={false} current={step.id} onOpen={open} />
            <RunList doc={doc} numbers={numbers} rollback current={step.id} onOpen={open} />
          </nav>
          <section className="runbook-group runbook-run-step" aria-labelledby={`${baseId}-step`}>
            <div className="runbook-run-step-head">
              <h3 id={`${baseId}-step`} ref={headingRef} tabIndex={-1}>
                {stepLabel(step, numbers)}
              </h3>
              <StatusTag step={step} />
            </div>
            <p className="runbook-run-task">{step.task.trim() || "This step has no task."}</p>
            <StepFacts step={step} timeZone={doc.fields.timeZone} targets={targets} />
            {running && !readOnly ? (
              <div className="runbook-run-actions" ref={actionsRef}>
                {stepFinished(step) ? (
                  <button type="button" className="btn btn-ghost" onClick={() => press(reopenStep(doc, step.id))}>
                    Reopen step
                  </button>
                ) : stepRunning(step) ? (
                  <>
                    <button type="button" className="btn btn-primary" onClick={() => finish("Done")}>
                      Done
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => finish("Failed")}>
                      Failed
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => finish("Skipped")}>
                      Skipped
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => press(reopenStep(doc, step.id))}>
                      Undo start
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn-primary" onClick={() => press(startStep(doc, step.id, stamp()))}>
                      Start step
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => finish("Skipped")}>
                      Skip step
                    </button>
                  </>
                )}
              </div>
            ) : (
              <p className="cable-hint">
                {readOnly
                  ? "This runbook is read-only here, so nothing can be recorded."
                  : progress.ended
                    ? "The change is finished. Reopen it to record more."
                    : "Start the change to record times and results."}
              </p>
            )}
            {running && step.status.trim().toLowerCase() === "failed" ? (
              <FailedChoices
                boxRef={failedRef}
                doc={doc}
                step={step}
                readOnly={readOnly}
                onOpen={open}
                onRetry={() => press(startStep(doc, step.id, stamp()))}
              />
            ) : null}
            <div className="runbook-group-fields">
              <StepText step={step} column="started" label="Started" readOnly={readOnly} doc={doc} onChange={onChange} />
              <StepText step={step} column="finished" label="Finished" readOnly={readOnly} doc={doc} onChange={onChange} />
              <StepText step={step} column="actualResult" label="Actual result" multiline readOnly={readOnly} doc={doc} onChange={onChange} />
              <StepText step={step} column="notes" label="Notes" multiline readOnly={readOnly} doc={doc} onChange={onChange} />
            </div>
          </section>
        </div>
      )}
      {finishing ? (
        <FinishDialog
          doc={doc}
          numbers={numbers}
          onClose={() => setFinishing(false)}
          onFinish={(result) => {
            setFinishing(false);
            onPress(finishChange(doc, result, stamp()));
          }}
        />
      ) : null}
    </div>
  );
}

function StatusTag({ step }: { step: RunbookStep }) {
  const status = statusOf(step);
  return (
    <span className="runbook-run-status" data-tone={status.tone}>
      <span aria-hidden="true">{status.mark}</span> {status.word}
    </span>
  );
}

function RunHeader({ doc, now, zone }: { doc: RunbookDocument; now: Date; zone: string }) {
  const progress = runProgress(doc);
  const { actualStart, actualEnd, plannedStart, plannedEnd, outcome } = doc.fields;
  const steps = `${progress.finished} of ${progress.total}${progress.failed > 0 ? `, ${progress.failed} failed` : ""}`;
  const planned = progress.planned === null ? "" : formatMinutes(progress.planned);
  const window = [plannedStart.trim(), plannedEnd.trim()].filter(Boolean).join(" to ");
  const elapsed = progress.started && !progress.ended ? minutesBetween(actualStart, clockText(now, zone), doc.fields.timeZone) : null;
  const total = changeMinutes(doc);
  const facts: [string, string][] = !progress.started
    ? [
        ["Planned window", window || "Not set"],
        ["Steps", String(progress.total)],
        ["Planned time", planned || "Not set"],
      ]
    : [
        ["Started", actualStart],
        progress.ended ? ["Ended", actualEnd] : ["Time since the start", elapsed === null || elapsed < 0 ? "Check the start time" : formatMinutes(elapsed)],
        ["Steps with a result", steps],
        ["Planned time", planned || "Not set"],
        ...(total !== null ? ([["Actual time", formatMinutes(total)]] as [string, string][]) : []),
        ...(progress.took ? ([["Timed steps so far", `${formatMinutes(progress.took.actual)}, planned ${formatMinutes(progress.took.planned)}`]] as [string, string][]) : []),
        ...(progress.ended && outcome.trim() ? ([["Outcome", outcome]] as [string, string][]) : []),
      ];
  return (
    <>
      <h3 className="runbook-run-title">{!progress.started ? "Not started" : progress.ended ? "Finished" : "In progress"}</h3>
      <dl className="runbook-record-list runbook-run-facts">
        {facts.map(([label, value]) => (
          <div key={label} className="runbook-record-item">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Names the clock that a press uses, and offers this computer's zone when the runbook has none that is known. */
function ZoneNote({ doc, now, zone, readOnly, onPress }: { doc: RunbookDocument; now: Date; zone: string; readOnly: boolean; onPress: (next: RunbookDocument) => void }) {
  const typed = doc.fields.timeZone.trim();
  const own = computerZone();
  if (zone) {
    return (
      <p className="cable-hint runbook-run-zone">
        Times are in {zone}, where it is {clockText(now, zone).slice(11)}.
      </p>
    );
  }
  return (
    <div className="runbook-run-zone">
      <p className="cable-hint">
        {typed ? `“${typed}” is not a time zone name such as America/New_York` : "This runbook has no time zone"}, so times are this computer's, {own}, where it is{" "}
        {clockText(now).slice(11)}.
      </p>
      {readOnly ? null : (
        <button type="button" className="btn btn-ghost" onClick={() => onPress(withRecordField(doc, "timeZone", own))}>
          Set the time zone to {own}
        </button>
      )}
    </div>
  );
}

function RunList({
  doc,
  numbers,
  rollback,
  current,
  onOpen,
}: {
  doc: RunbookDocument;
  numbers: Map<string, number>;
  rollback: boolean;
  current: string;
  onOpen: (id: string) => void;
}) {
  const steps = doc.steps.filter((step) => isRollbackStep(step) === rollback);
  const listId = useId();
  if (steps.length === 0) return null;
  return (
    <div className="runbook-run-part">
      <h3 id={listId} className="runbook-run-part-title">
        {rollback ? "Rollback steps" : "Steps"}
      </h3>
      {rollback && !rollbackStarted(doc) ? <p className="cable-hint">Only if the change is rolled back.</p> : null}
      <ol aria-labelledby={listId}>
        {steps.map((step) => (
          <li key={step.id}>
            <button type="button" className="runbook-run-item" aria-current={step.id === current ? "step" : undefined} onClick={() => onOpen(step.id)}>
              <span className="runbook-run-item-text">
                <span className="runbook-run-item-label">{stepLabel(step, numbers)}</span>
                <span className="runbook-run-item-task">{step.task.trim() || "No task"}</span>
              </span>
              <StatusTag step={step} />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepFacts({ step, timeZone, targets }: { step: RunbookStep; timeZone: string; targets: readonly string[] }) {
  const target = stepTargetDocument(step.target, targets);
  const minutes = stepMinutes(step, timeZone);
  const plan = durationMinutes(step.duration);
  const facts: [string, string][] = [
    ["Owner", step.owner],
    ["Planned time", step.plannedTime],
    ["Planned duration", plan === null ? step.duration : formatMinutes(plan)],
    ["Actual duration", minutes === null ? "" : formatMinutes(minutes)],
  ];
  return (
    <>
      {step.details.trim() ? <CommandBlock key={step.id} title="Details or commands" command={step.details} /> : null}
      <dl className="runbook-record-list runbook-run-facts">
        {step.target.trim() ? (
          <div className="runbook-record-item">
            <dt>Target or CI</dt>
            <dd>
              {step.target}{" "}
              {target ? (
                <Link className="runbook-run-open" to={libraryEditHref(target)} aria-label={`Open ${target}`}>
                  Open
                </Link>
              ) : null}
            </dd>
          </div>
        ) : null}
        {facts
          .filter(([, value]) => value.trim())
          .map(([label, value]) => (
            <div key={label} className="runbook-record-item">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        {step.expectedResult.trim() ? (
          <div className="runbook-record-item is-wide">
            <dt>Expected result</dt>
            <dd>{step.expectedResult}</dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}

/** A failed step asks what to do. Nothing moves by itself. */
function FailedChoices({ boxRef, doc, step, readOnly, onOpen, onRetry }: { boxRef: Ref<HTMLDivElement>; doc: RunbookDocument; step: RunbookStep; readOnly: boolean; onOpen: (id: string) => void; onRetry: () => void }) {
  const rollback = isRollbackStep(step) ? null : firstRollbackStep(doc);
  const next = nextStep(doc, step.id);
  const trigger = doc.fields.rollbackTrigger.trim();
  return (
    <div ref={boxRef} tabIndex={-1} className="runbook-run-failed" role="group" aria-label="This step failed">
      <p>
        <strong>This step failed. What next?</strong>
      </p>
      {trigger ? (
        <p className="runbook-run-trigger">
          <span>Rollback trigger and decision point</span>
          {trigger}
        </p>
      ) : null}
      <div className="runbook-run-actions">
        {rollback ? (
          <button type="button" className="btn btn-primary" onClick={() => onOpen(rollback.id)}>
            Go to rollback
          </button>
        ) : null}
        {next ? (
          <button type="button" className="btn btn-ghost" onClick={() => onOpen(next.id)}>
            Continue
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={onRetry}>
          Try this step again
        </button>
      </div>
    </div>
  );
}

function StepText({
  doc,
  step,
  column,
  label,
  multiline = false,
  readOnly,
  onChange,
}: {
  doc: RunbookDocument;
  step: RunbookStep;
  column: StepField;
  label: string;
  multiline?: boolean;
  readOnly: boolean;
  onChange: (next: RunbookDocument) => void;
}) {
  const id = useId();
  const set = (value: string) => {
    if (!readOnly) onChange({ ...doc, steps: doc.steps.map((item) => (item.id === step.id ? withStepField(item, column, value) : item)) });
  };
  return (
    <div className={multiline ? "runbook-field is-wide" : "runbook-field"}>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea id={id} rows={3} value={step[column]} readOnly={readOnly} onChange={(event) => set(event.target.value)} />
      ) : (
        <input id={id} value={step[column]} readOnly={readOnly} placeholder="YYYY-MM-DD HH:MM" onChange={(event) => set(event.target.value)} />
      )}
    </div>
  );
}

function FinishDialog({
  doc,
  numbers,
  onClose,
  onFinish,
}: {
  doc: RunbookDocument;
  numbers: Map<string, number>;
  onClose: () => void;
  onFinish: (result: { outcome: string; closeNotes: string }) => void;
}) {
  const baseId = useId();
  const left = unfinishedSteps(doc);
  const guess = rollbackStarted(doc) ? "Rolled back" : runProgress(doc).failed > 0 ? "Successful with issues" : "Successful";
  const [outcome, setOutcome] = useState(doc.fields.outcome.trim() || guess);
  const [closeNotes, setCloseNotes] = useState(doc.fields.closeNotes);
  const choices: string[] = [...OUTCOME_CHOICES];
  if (!choices.includes(outcome)) choices.unshift(outcome);
  return (
    <Modal title="Finish change" confirmLabel="Finish change" className="runbook-finish-dialog" onClose={onClose} onConfirm={() => onFinish({ outcome, closeNotes })}>
      <p className="dialog-note">This records the actual end and sets State to Review.</p>
      {left.length > 0 ? (
        <section className="ipplan-used-change" aria-label="Steps without a result">
          <p className="ipplan-used-title">{left.length === 1 ? "1 step has no result" : `${left.length} steps have no result`}</p>
          <ul className="site-links-list">
            {left.slice(0, 20).map((step) => (
              <li key={step.id}>
                {stepLabel(step, numbers)}: {step.task.trim() || "No task"}
              </li>
            ))}
            {left.length > 20 ? <li>And {left.length - 20} more</li> : null}
          </ul>
        </section>
      ) : null}
      <div className="runbook-field">
        <label htmlFor={`${baseId}-outcome`}>Outcome</label>
        <select id={`${baseId}-outcome`} value={outcome} onChange={(event) => setOutcome(event.target.value)}>
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      </div>
      <div className="runbook-field">
        <label htmlFor={`${baseId}-notes`}>Close notes</label>
        <textarea id={`${baseId}-notes`} rows={4} value={closeNotes} onChange={(event) => setCloseNotes(event.target.value)} />
      </div>
    </Modal>
  );
}
