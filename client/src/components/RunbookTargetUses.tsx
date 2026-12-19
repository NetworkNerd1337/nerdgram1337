import { Link } from "react-router-dom";
import { runbookEditHref } from "../lib/runbookPaths";
import type { RunbookTargetUse } from "../../../server/src/runbooks/targets.ts";

/**
 * The change runbooks with a step whose Target or CI names this document.
 * Shows nothing when no runbook targets it.
 */
export function RunbookTargetUses({ runbooks }: { runbooks: readonly RunbookTargetUse[] | undefined }) {
  if (!runbooks || runbooks.length === 0) return null;
  return (
    <section className="runbook-group" aria-label="Change runbooks">
      <h3 className="runbook-group-title">Change runbooks</h3>
      <p className="cable-hint">
        {runbooks.length === 1 ? "1 change runbook has" : `${runbooks.length} change runbooks have`} a step that targets this document.
      </p>
      <div className="cable-table-scroll">
        <table className="cable-table ipplan-use-table" data-testid="runbook-target-uses">
          <thead>
            <tr>
              <th scope="col">Change runbook</th>
              <th scope="col">Steps</th>
            </tr>
          </thead>
          <tbody>
            {runbooks.map((runbook) => (
              <tr key={runbook.path}>
                <th scope="row">
                  <Link className="rack-plan-open" to={runbookEditHref(runbook.path)} aria-label={`Open ${runbook.name} in runbook`}>
                    {runbook.name}
                  </Link>{" "}
                  <span className="cable-path">{runbook.path}</span>
                </th>
                <td>
                  {runbook.steps
                    .map((step) => (step.task ? `${step.label}: ${step.task}` : step.label))
                    .join("; ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
