import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { checkConfigAgainstPlan, planFindingSummary, readConfigFacts } from "../../../server/src/ipplans/configCheck.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { api } from "../api";
import type { ConfigFormat } from "../lib/configTree";
import { ipPlanEditHref } from "../lib/ipPlanPaths";

type Loaded = { path: string; name: string; document: IpPlanDocument | null; error: string };

/**
 * Check against IP plan: the differences between the configuration on the
 * page and one plan. The plan is read, never written, and is read again when
 * the window regains focus. The configuration is compared in this page.
 */
export function ConfigPlanCheck({
  source,
  format,
  planPath,
  onChoosePlan,
  onShowLine,
  notice = "",
}: {
  source: string;
  format: ConfigFormat;
  /** The plan to check against, or blank before one is chosen. */
  planPath: string;
  onChoosePlan: () => void;
  /** Select a line, counted from 1, in the configuration paste. */
  onShowLine: (line: number) => void;
  notice?: string;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!planPath) return;
    let alive = true;
    const pull = () => {
      api.readIpPlan(planPath).then(
        (file) => {
          if (alive) setLoaded({ path: planPath, name: file.document.name, document: file.document, error: "" });
        },
        (err: unknown) => {
          if (alive) {
            setLoaded({
              path: planPath,
              name: "",
              document: null,
              error: err instanceof Error && err.message ? err.message : "The IP and VLAN plan could not be read.",
            });
          }
        },
      );
    };
    pull();
    window.addEventListener("focus", pull);
    return () => {
      alive = false;
      window.removeEventListener("focus", pull);
    };
  }, [planPath]);
  const shown = loaded && loaded.path === planPath ? loaded : null;
  const facts = useMemo(() => readConfigFacts(source, format), [format, source]);
  const findings = useMemo(() => (shown?.document ? checkConfigAgainstPlan(facts, shown.document) : []), [facts, shown]);
  const planHref = ipPlanEditHref(planPath);

  return (
    <section className="config-plan-check" aria-label="Check against IP plan">
      <div className="cable-toolbar">
        <p className="cable-hint runbook-summary">
          {!planPath ? (
            "Choose an IP and VLAN plan to compare with this configuration."
          ) : (
            <>
              Checked against <strong>{shown?.name || planPath}</strong> <span className="cable-path">{planPath}</span>
            </>
          )}
        </p>
        <button type="button" className="btn" onClick={onChoosePlan}>
          {planPath ? "Change plan" : "Choose a plan"}
        </button>
        {planPath ? (
          <Link className="rack-plan-open" to={planHref}>
            Open plan
          </Link>
        ) : null}
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {shown?.error ? (
        <div className="error-banner" role="alert">
          {shown.error}
        </div>
      ) : null}
      {planPath && !shown ? <p role="status">Reading the plan…</p> : null}
      {shown?.document ? (
        <>
          <p role="status" className="config-plan-summary">
            {planFindingSummary(findings, facts)}
          </p>
          {findings.length > 0 ? (
            <ul className="config-plan-findings" aria-label="Differences from the plan">
              {findings.map((finding, index) => (
                <li key={`${finding.line}:${finding.kind}:${index}`} data-kind={finding.kind}>
                  <button
                    type="button"
                    className="btn btn-ghost config-plan-line"
                    aria-label={`Show line ${finding.line} in the configuration`}
                    onClick={() => onShowLine(finding.line)}
                  >
                    Line {finding.line}
                  </button>
                  <span className="config-plan-message">{finding.message}</span>
                  <Link
                    className="rack-plan-open"
                    to={`${planHref}?view=${finding.table}`}
                    aria-label={`Open ${finding.table === "vlans" ? "VLANs" : "subnets"} in IP plan, for line ${finding.line}`}
                  >
                    Open in IP plan
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
