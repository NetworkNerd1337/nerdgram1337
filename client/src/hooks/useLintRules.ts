import { useEffect, useState } from "react";
import { LINT_RULES_EVENT, readLintRules, type LintRuleId } from "../lib/lintSettings";

/** The rule switches saved in this browser, read again when they change here or in another tab. */
export function useLintRules(): Record<LintRuleId, boolean> {
  const [rules, setRules] = useState(readLintRules);
  useEffect(() => {
    const refresh = () => setRules(readLintRules());
    window.addEventListener(LINT_RULES_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(LINT_RULES_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return rules;
}
