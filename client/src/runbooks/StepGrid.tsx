import {
  useEffect,
  useId,
  useMemo,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { useOpenHref } from "../hooks/useOpenHref";
import { useRowMenu, type RowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import {
  STEP_GROUP_CHOICES,
  addStep,
  bulkEditSteps,
  deleteSteps,
  duplicateStep,
  fillDownVisibleSteps,
  filterSteps,
  formatMinutes,
  groupSteps,
  moveSteps,
  pasteVisibleSteps,
  runbookSummary,
  stepSuggestions,
  updateStep,
  validateRunbook,
  type StepGroupBy,
} from "../../../server/src/runbooks/grid.ts";
import {
  PHASE_CHOICES,
  STEP_COLUMNS,
  STEP_STATUS_CHOICES,
  stepFieldValue,
  stepLabel,
  stepNumbers,
  visibleStepColumns,
  type RunbookDocument,
  type RunbookStep,
  type StepField,
} from "../../../server/src/runbooks/model.ts";
import { RUNBOOK_ROWS_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, addedId, rowIdOf, useRowPager } from "../components/SectionPager";
import { rowCellSelector, type OpenAt } from "../lib/openAt";
import { stepTargetDocument, stepTargetSuggestions } from "../lib/runbookTargets";
import { libraryEditHref } from "../lib/circuitPaths";

/** Suggestions every runbook offers, before the values it already uses. */
const COLUMN_CHOICES: Partial<Record<StepField, readonly string[]>> = {
  phase: PHASE_CHOICES,
  status: STEP_STATUS_CHOICES,
  duration: ["5", "10", "15", "30", "60"],
};

/** Columns that hold more than one line, such as a block of commands. */
const MULTILINE: ReadonlySet<StepField> = new Set<StepField>(["details", "expectedResult", "actualResult", "notes"]);

const BULK_FIELDS: { id: StepField; label: string; placeholder: string }[] = [
  { id: "phase", label: "Phase", placeholder: "Leave blank to keep" },
  { id: "owner", label: "Owner", placeholder: "Leave blank to keep" },
  { id: "target", label: "Target or CI", placeholder: "Leave blank to keep" },
  { id: "duration", label: "Duration (min)", placeholder: "Leave blank to keep" },
  { id: "plannedTime", label: "Planned time", placeholder: "Leave blank to keep" },
];

const NO_TARGETS: readonly string[] = [];

function columnSuggestions(doc: RunbookDocument, column: StepField, targets: readonly string[]): string[] {
  const used = stepSuggestions(doc, column, COLUMN_CHOICES[column] ?? []);
  return column === "target" ? stepTargetSuggestions(used, targets) : used;
}

/** One line with totals for the whole runbook. Filters do not change it. */
export function RunbookStepSummary({ doc }: { doc: RunbookDocument }) {
  const summary = runbookSummary(doc);
  const parts = [`${summary.steps} ${summary.steps === 1 ? "step" : "steps"}`, `${summary.done} done`];
  if (summary.failed > 0) parts.push(`${summary.failed} failed`);
  if (summary.rollbackSteps > 0) parts.push(`${summary.rollbackSteps} rollback`);
  const time = summary.minutes === null ? "" : `. About ${formatMinutes(summary.minutes)} before rollback`;
  return (
    <p className="cable-hint runbook-summary">
      {parts.join(", ")}
      {time}
    </p>
  );
}

export function StepGrid({
  doc,
  onChange,
  readOnly = false,
  presenting = false,
  onCellDraft,
  targets = NO_TARGETS,
  openAt = null,
  onOpened,
}: {
  doc: RunbookDocument;
  onChange: (next: RunbookDocument) => void;
  readOnly?: boolean;
  /** Present hides the edit toolbar and the selection column. */
  presenting?: boolean;
  onCellDraft?: (stepId: string, columnId: string, value: string, committed: string) => void;
  /** Library documents a step can target: suggested in the Target column, and opened from it. */
  targets?: readonly string[];
  /** The row and column a link names: its page opens and the cell takes focus. */
  openAt?: OpenAt | null;
  onOpened?: () => void;
}) {
  const listId = useId();
  const [filter, setFilter] = useState("");
  const [group, setGroup] = useState<StepGroupBy>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ id: string; column: string } | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [hiddenDraft, setHiddenDraft] = useState<string[]>(doc.hiddenColumns);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPatch, setBulkPatch] = useState<Record<string, string>>({});
  const [hint, setHint] = useState("");
  /** A column a link names shows until the page or the Columns choice changes, even when the document hides it. */
  const [linkedColumn, setLinkedColumn] = useState(openAt?.field ?? "");
  const hiddenHere = doc.hiddenColumns.filter((id) => id !== linkedColumn);
  const columns = visibleStepColumns({ hiddenColumns: hiddenHere });
  const warnings = useMemo(() => validateRunbook(doc).filter((warning) => warning.stepId !== null), [doc]);
  const numbers = useMemo(() => stepNumbers(doc.steps), [doc.steps]);
  const groups = useMemo(() => groupSteps(filterSteps(doc.steps, filter), group), [doc.steps, filter, group]);
  const pageRows = useMemo(() => groups.flatMap((item) => item.steps), [groups]);
  const rowPager = useRowPager(pageRows, rowIdOf, { storageKey: RUNBOOK_ROWS_PAGE_KEY, resetKey: `${filter}\n${group}` });
  const rowsOf = (item: typeof doc) => item.steps;
  const { reveal } = rowPager;
  const openRow = openAt?.row ?? "";
  const openSelector = openRow ? rowCellSelector("data-step-cell", `${openRow}:`, columns, openAt?.field ?? "") : "";
  useEffect(() => {
    if (!openRow) return;
    reveal(openRow, openSelector);
    onOpened?.();
  }, [onOpened, openRow, openSelector, reveal]);
  /** Save a change, then open the page that holds the added or moved row. */
  const changeAndReveal = (next: typeof doc, id?: string) => {
    onChange(next);
    const shown = id ?? addedId(rowsOf(doc), rowsOf(next));
    if (shown) rowPager.reveal(shown, undefined, { afterChange: true });
  };
  const visibleIds = () => groups.flatMap((item) => item.steps.map((step) => step.id));

  const toggleSelected = (id: string, on: boolean) => {
    setSelected((current) => (on ? [...new Set([...current, id])] : current.filter((item) => item !== id)));
  };

  /** The steps a move or duplicate acts on: the selection, or the step with the focused cell. */
  const targetIds = (): string[] => (selected.length > 0 ? selected : focus ? [focus.id] : []);

  const moveFocus = (id: string, column: string, rowDelta: number, colDelta: number) => {
    const flat = groups.flatMap((item) => item.steps);
    const row = flat.findIndex((step) => step.id === id);
    const columnIndex = columns.findIndex((item) => item.id === column);
    const nextStep = flat[row + rowDelta];
    const nextColumn = columns[columnIndex + colDelta];
    if (!nextStep || !nextColumn) return;
    rowPager.reveal(nextStep.id, `[data-step-cell="${nextStep.id}:${nextColumn.id}"]`);
    setFocus({ id: nextStep.id, column: nextColumn.id });
  };

  const onPaste = (id: string, column: string, event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData("text/plain");
    // A multi-line cell takes a pasted block of commands as it is. Only tab-separated text is a spreadsheet paste.
    const spreadsheet = text.includes("\t") || (!MULTILINE.has(column as StepField) && text.includes("\n"));
    if (!spreadsheet) return;
    event.preventDefault();
    const columnIndex = columns.findIndex((item) => item.id === column);
    onChange(pasteVisibleSteps(doc, columns.map((item) => item.id), visibleIds(), id, Math.max(0, columnIndex), text));
  };

  const locked = readOnly || presenting;
  const filtered = filter.trim() !== "" && groups.every((item) => item.steps.length === 0) && doc.steps.length > 0;
  const moveBlocked = readOnly || group !== "none" || filter.trim() !== "";
  const moveDisabled = moveBlocked || targetIds().length === 0;
  const openBulkEdit = () => {
    setBulkStatus("");
    setBulkPatch({});
    setBulkOpen(true);
  };
  const openHref = useOpenHref();
  const rowMenu = useRowMenu({
    rows: doc.steps,
    selected,
    plural: "steps",
    cell: "data-step-cell",
    build: (ids, id, column) => {
      const step = doc.steps.find((item) => item.id === id);
      if (!step || presenting) return [];
      const one = ids.length === 1;
      const target = one ? stepTargetDocument(step.target, targets) : null;
      return rowActionItems({
        count: ids.length,
        open: [target !== null && { label: "Open target", onSelect: () => openHref(libraryEditHref(target)) }],
        ...(readOnly
          ? {}
          : {
              duplicate: () => changeAndReveal(ids.reduce(duplicateStep, doc)),
              fillDown: {
                column: columns.find((item) => item.id === column)?.label,
                run: () => onChange(fillDownVisibleSteps(doc, column, visibleIds(), id, stepFieldValue(step, column), one ? [] : ids)),
              },
              move: moveBlocked ? undefined : (direction) => changeAndReveal(moveSteps(doc, ids, direction), ids[0]),
              bulkEdit: openBulkEdit,
              remove: () => {
                onChange(deleteSteps(doc, ids));
                setSelected((current) => current.filter((item) => !ids.includes(item)));
              },
            }),
      });
    },
  });

  return (
    <div className="cable-grid-wrap">
      {presenting ? null : (
        <div className="cable-toolbar" role="toolbar" aria-label="Step tools">
          <button type="button" className="btn btn-primary" disabled={locked} onClick={() => changeAndReveal(addStep(doc))}>
            Add row
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const header = ["Step", ...columns.map((column) => column.label)].join("\t");
              const rows = groups
                .flatMap((item) => item.steps)
                .map((step) =>
                  [String(numbers.get(step.id) ?? ""), ...columns.map((column) => stepFieldValue(step, column.id).replace(/\n/g, " "))].join(
                    "\t",
                  ),
                );
              const clipboard = navigator.clipboard;
              if (!clipboard) return;
              void clipboard.writeText([header, ...rows].join("\n"));
            }}
          >
            Copy
          </button>
          <button type="button" className="btn" disabled={readOnly || !focus} onClick={() => focus && changeAndReveal(duplicateStep(doc, focus.id))}>
            Duplicate
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly || selected.length === 0}
            onClick={() => {
              onChange(deleteSteps(doc, selected));
              setSelected([]);
            }}
          >
            Delete
          </button>
          <button
            type="button"
            className="btn"
            disabled={moveDisabled}
            title={group !== "none" || filter.trim() ? "Clear the filter and grouping to move steps." : undefined}
            onClick={() => changeAndReveal(moveSteps(doc, targetIds(), "up"), targetIds()[0])}
          >
            Move up
          </button>
          <button
            type="button"
            className="btn"
            disabled={moveDisabled}
            title={group !== "none" || filter.trim() ? "Clear the filter and grouping to move steps." : undefined}
            onClick={() => changeAndReveal(moveSteps(doc, targetIds(), "down"), targetIds()[0])}
          >
            Move down
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly}
            onClick={() => {
              if (!focus) {
                setHint("Choose a cell, then fill down.");
                return;
              }
              const step = doc.steps.find((item) => item.id === focus.id);
              if (!step) return;
              setHint("");
              onChange(fillDownVisibleSteps(doc, focus.column, visibleIds(), focus.id, stepFieldValue(step, focus.column), selected));
            }}
          >
            Fill down
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly || selected.length === 0}
            onClick={openBulkEdit}
          >
            Bulk edit
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setHiddenDraft(hiddenHere);
              setColumnsOpen(true);
            }}
          >
            Columns
          </button>
          <label className="cable-inline">
            Filter
            <input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter steps" />
          </label>
          <label className="cable-inline">
            Group
            <select value={group} aria-label="Group steps" onChange={(event) => setGroup(event.target.value as StepGroupBy)}>
              {STEP_GROUP_CHOICES.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {hint ? <p className="cable-note" role="status">{hint}</p> : null}
      {doc.steps.length === 0 ? (
        <p className="empty-state">No steps yet. Add a row, or paste rows from a spreadsheet into the first cell.</p>
      ) : null}
      {filtered ? <p className="empty-state">No steps match that filter.</p> : null}
      <div className="cable-table-scroll" ref={rowPager.attachScroll}>
        <table className="cable-table runbook-table">
          <thead>
            <tr>
              {presenting ? null : (
                <th scope="col">
                  <span className="visually-hidden">Select</span>
                </th>
              )}
              <th scope="col" className="runbook-step-number">
                Step
              </th>
              {columns.map((column) => (
                <th key={column.id} scope="col">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((item) => {
              const pageItems = item.steps.filter((row) => rowPager.pageKeys.has(row.id));
              return pageItems.length === 0 ? null : (
                <GroupRows
                  key={item.key || "all"}
                  groupKey={item.key}
                  columns={columns}
                  steps={pageItems}
                  numbers={numbers}
                  selected={selected}
                  listId={listId}
                  doc={doc}
                  onToggle={toggleSelected}
                  menu={rowMenu}
                  onChange={onChange}
                  onFocus={setFocus}
                  onMove={moveFocus}
                  onPaste={onPaste}
                  onCellDraft={onCellDraft}
                  readOnly={locked}
                  presenting={presenting}
                  targets={targets}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      <PagerBar
        pager={rowPager}
        count={pageRows.length}
        defaultSize={TABLE_DEFAULT_PAGE_SIZE}
        className="table-pager"
        selectLabel="Steps per page"
        navLabel="Step pages"
      />
      {presenting
        ? null
        : columns.map((column) => (
            <datalist id={`${listId}-${column.id}`} key={column.id}>
              {columnSuggestions(doc, column.id, targets).map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          ))}
      <div role="status" aria-live="polite">
        {warnings.length > 0 ? (
          <div className="cable-warnings">
            {warnings.map((warning) => (
              <p key={`${warning.stepId}-${warning.message}`}>{warning.message}</p>
            ))}
          </div>
        ) : null}
      </div>
      {columnsOpen ? (
        <Modal
          title="Columns"
          confirmLabel="Apply"
          onClose={() => setColumnsOpen(false)}
          onConfirm={() => {
            onChange({ ...doc, hiddenColumns: hiddenDraft });
            setLinkedColumn("");
            setColumnsOpen(false);
          }}
        >
          <div className="cable-checks">
            {STEP_COLUMNS.map((column) => (
              <label key={column.id}>
                <input
                  type="checkbox"
                  checked={!hiddenDraft.includes(column.id)}
                  onChange={(event) =>
                    setHiddenDraft((current) =>
                      event.target.checked ? current.filter((id) => id !== column.id) : [...current, column.id],
                    )
                  }
                />
                {column.label}
              </label>
            ))}
          </div>
        </Modal>
      ) : null}
      {bulkOpen ? (
        <Modal
          title="Bulk edit"
          confirmLabel="Apply"
          onClose={() => setBulkOpen(false)}
          onConfirm={() => {
            onChange(bulkEditSteps(doc, selected, { ...bulkPatch, status: bulkStatus }));
            setBulkOpen(false);
          }}
        >
          <p className="dialog-note">
            Changes {selected.length} selected {selected.length === 1 ? "step" : "steps"}. A blank field keeps what each step has.
          </p>
          <label className="cable-field">
            Status
            <select value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value)}>
              <option value="">Keep</option>
              {STEP_STATUS_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {choice}
                </option>
              ))}
            </select>
          </label>
          {BULK_FIELDS.map((field) => (
            <label className="cable-field" key={field.id}>
              {field.label}
              <input
                value={bulkPatch[field.id] ?? ""}
                list={`${listId}-bulk-${field.id}`}
                placeholder={field.placeholder}
                onChange={(event) => setBulkPatch((current) => ({ ...current, [field.id]: event.target.value }))}
              />
              <datalist id={`${listId}-bulk-${field.id}`}>
                {stepSuggestions(doc, field.id, COLUMN_CHOICES[field.id] ?? []).map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>
          ))}
        </Modal>
      ) : null}
    </div>
  );
}

function GroupRows({
  groupKey,
  columns,
  steps,
  numbers,
  selected,
  listId,
  doc,
  onToggle,
  menu,
  onChange,
  onFocus,
  onMove,
  onPaste,
  onCellDraft,
  readOnly,
  presenting = false,
  targets,
}: {
  groupKey: string;
  columns: { id: StepField; label: string }[];
  steps: RunbookStep[];
  numbers: Map<string, number>;
  selected: string[];
  listId: string;
  doc: RunbookDocument;
  onToggle: (id: string, on: boolean) => void;
  menu: RowMenu;
  onChange: (next: RunbookDocument) => void;
  onFocus: (focus: { id: string; column: string }) => void;
  onMove: (id: string, column: string, rowDelta: number, colDelta: number) => void;
  onPaste: (id: string, column: string, event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onCellDraft?: (stepId: string, columnId: string, value: string, committed: string) => void;
  readOnly: boolean;
  presenting?: boolean;
  targets: readonly string[];
}) {
  return (
    <>
      {groupKey ? (
        <tr className="cable-group">
          <th colSpan={columns.length + (presenting ? 1 : 2)} scope="colgroup">
            {groupKey} ({steps.length})
          </th>
        </tr>
      ) : null}
      {steps.map((step) => {
        const name = stepLabel(step, numbers);
        const status = step.status.trim().toLowerCase().replace(/\s+/g, "-");
        return (
          <tr key={step.id} data-status={status || undefined} {...menu.row(step.id, name)}>
            {presenting ? null : (
              <td>
                {menu.tools(
                  step.id,
                  name,
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    aria-label={`Select ${name}`}
                    checked={selected.includes(step.id)}
                    onChange={(event) => onToggle(step.id, event.target.checked)}
                  />,
                )}
              </td>
            )}
            <td className="runbook-step-number" title={name}>
              {numbers.get(step.id) ?? ""}
            </td>
            {columns.map((column) => {
              const document = column.id === "target" && !presenting ? stepTargetDocument(step.target, targets) : null;
              return (
              <td key={column.id} className={column.id === "task" ? "cable-id-cell" : document ? "runbook-target-cell" : undefined}>
                <StepCell
                  key={`${step.id}:${column.id}`}
                  stepRow={step.id}
                  columnId={column.id}
                  label={`${column.label} for ${name}`}
                  listId={`${listId}-${column.id}`}
                  multiline={MULTILINE.has(column.id)}
                  readOnly={readOnly}
                  committed={stepFieldValue(step, column.id)}
                  onDraft={(value) => onCellDraft?.(step.id, column.id, value, stepFieldValue(step, column.id))}
                  onCommit={(value) => onChange(updateStep(doc, step.id, column.id, value))}
                  onFocus={() => onFocus({ id: step.id, column: column.id })}
                  onPaste={(event) => onPaste(step.id, column.id, event)}
                  onMove={(rowDelta, colDelta) => onMove(step.id, column.id, rowDelta, colDelta)}
                />
                {document ? (
                  <Link className="rack-plan-open runbook-target-open" to={libraryEditHref(document)} aria-label={`Open ${document}`}>
                    Open
                  </Link>
                ) : null}
              </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}

/**
 * A cell keeps keystrokes local until blur or Enter. A multi-line cell is a
 * text area: Enter adds a line, and Ctrl+Enter or Cmd+Enter commits.
 */
function StepCell({
  stepRow,
  columnId,
  label,
  listId,
  multiline,
  readOnly,
  committed,
  onDraft,
  onCommit,
  onFocus,
  onPaste,
  onMove,
}: {
  stepRow: string;
  columnId: string;
  label: string;
  listId: string;
  multiline: boolean;
  readOnly: boolean;
  committed: string;
  onDraft?: (value: string) => void;
  onCommit: (value: string) => void;
  onFocus: () => void;
  onPaste: (event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onMove: (rowDelta: number, colDelta: number) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(committed);
  // A background save updates the committed value. Keep whatever the focused cell is showing.
  if (!focused && text !== committed) setText(committed);
  const commit = (value: string) => {
    if (readOnly || value === committed) return;
    onCommit(value);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const target = event.currentTarget;
    if (multiline) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        commit(target.value);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      commit(target.value);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      commit(target.value);
      onMove(1, 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      commit(target.value);
      onMove(-1, 0);
    } else if (event.key === "ArrowRight" && target.selectionStart === target.value.length) {
      commit(target.value);
      onMove(0, 1);
    } else if (event.key === "ArrowLeft" && target.selectionStart === 0) {
      commit(target.value);
      onMove(0, -1);
    }
  };
  const shared = {
    "data-step-cell": `${stepRow}:${columnId}`,
    "aria-label": label,
    readOnly,
    value: text,
    onChange: (event: { target: { value: string } }) => {
      if (readOnly) return;
      const value = event.target.value;
      setText(value);
      onDraft?.(value);
    },
    onBlur: () => {
      setFocused(false);
      commit(text);
    },
    onFocus: () => {
      setFocused(true);
      onFocus();
    },
    onPaste,
    onKeyDown,
  };
  if (multiline) {
    const lines = Math.min(6, Math.max(1, text.split("\n").length));
    // Commands keep a fixed-width font. Results and notes read as prose.
    const className = columnId === "details" ? "runbook-cell-text runbook-cell-code" : "runbook-cell-text";
    return <textarea {...shared} rows={lines} className={className} />;
  }
  return <input {...shared} list={listId} />;
}
