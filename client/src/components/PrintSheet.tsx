import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export type PrintSheetSection = {
  heading: string;
  /** First row is the header. */
  table: readonly (readonly string[])[];
  /** "fields" prints a Field and Value table with the field names as row headers. */
  layout?: "fields" | "table";
  /** Start this section on a new printed page. */
  pageStart?: boolean;
  /** Shown when the table has no rows. */
  emptyText?: string;
};

/** Body class that hides the app and shows only the sheet while it prints. */
export const PRINT_SHEET_CLASS = "is-printing-sheet";

/**
 * A print-only document. It mounts outside the app, opens the print dialog,
 * and calls onDone when printing ends, so the page on screen never changes.
 */
export function PrintSheet({
  title,
  subtitle,
  sections,
  onDone,
}: {
  title: string;
  subtitle?: string;
  sections: readonly PrintSheetSection[];
  onDone: () => void;
}) {
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  // Print once per mount. A new onDone on a later render does not print again.
  useEffect(() => {
    document.body.classList.add(PRINT_SHEET_CLASS);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      onDoneRef.current();
    };
    window.addEventListener("afterprint", finish);
    // Wait one tick so the sheet is in the page before the print dialog reads it.
    const timer = window.setTimeout(() => {
      if (typeof window.print === "function") window.print();
      else finish();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", finish);
      document.body.classList.remove(PRINT_SHEET_CLASS);
    };
  }, []);

  return createPortal(
    <div className="print-sheet" aria-hidden="true">
      <h1>{title}</h1>
      {subtitle ? <p className="print-sheet-subtitle">{subtitle}</p> : null}
      {sections.map((section, index) => (
        <section
          key={`${index}-${section.heading}`}
          className={section.pageStart ? "print-sheet-section is-page-start" : "print-sheet-section"}
        >
          <h2>{section.heading}</h2>
          {section.table.length <= 1 ? (
            <p>{section.emptyText ?? "Nothing to print."}</p>
          ) : section.layout === "fields" ? (
            <table className="print-sheet-fields">
              <tbody>
                {section.table.slice(1).map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    <th scope="row">{row[0]}</th>
                    <td>{row[1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="print-sheet-table">
              <thead>
                <tr>
                  {(section.table[0] ?? []).map((cell, cellIndex) => (
                    <th key={cellIndex} scope="col">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.table.slice(1).map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}
    </div>,
    document.body,
  );
}
