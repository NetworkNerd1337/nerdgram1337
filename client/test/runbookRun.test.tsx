/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankStep, emptyRunbook, type RunbookDocument } from "../../server/src/runbooks/model.ts";
import { RunbookRun } from "../src/runbooks/RunbookRun";
import { runbookPdfRows } from "../src/runbooks/download";
import { runbookShareSections } from "../src/runbooks/shareRunbooks";

function plan(timeZone = "UTC"): RunbookDocument {
  const doc = emptyRunbook("Swap");
  doc.fields.timeZone = timeZone;
  doc.steps = [
    { ...blankStep("a", "Pre-check"), task: "Back up", duration: "5" },
    { ...blankStep("b", "Implementation"), task: "Move", target: "Core.mmd" },
    { ...blankStep("r", "Rollback"), task: "Move back" },
  ];
  return doc;
}

let host: HTMLDivElement;
let root: Root;
let latest: RunbookDocument;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-08T06:50:00Z") });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function Harness({ start, readOnly }: { start: RunbookDocument; readOnly: boolean }) {
  const [doc, setDoc] = useState(start);
  const set = (next: RunbookDocument) => {
    latest = next;
    setDoc(next);
  };
  return <RunbookRun doc={doc} readOnly={readOnly} targets={["Core.mmd"]} onChange={set} onPress={set} />;
}
const show = (start: RunbookDocument, readOnly = false) =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <Harness start={start} readOnly={readOnly} />
      </MemoryRouter>,
    ),
  );
const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name);
const press = (name: string) => act(async () => button(name)!.click());
const at = (iso: string) => vi.setSystemTime(new Date(iso));

describe("the Run tab", () => {
  it("records times on the runbook's clock, across a daylight saving change", async () => {
    await show(plan("America/New_York"));
    expect(host.textContent).toContain("Times are in America/New_York, where it is 01:50.");
    expect(button("Start step")).toBeUndefined();
    await press("Start change");
    await press("Start step");
    at("2026-03-08T07:10:00Z");
    await press("Done");
    expect(latest.steps[0]).toMatchObject({ status: "Done", started: "2026-03-08 01:50", finished: "2026-03-08 03:10" });
    expect(host.textContent).toContain("20 min, planned 5 min");
    expect(document.activeElement?.textContent).toBe("Implementation 1");
    expect(host.querySelector('a[aria-label="Open Core.mmd"]')).not.toBeNull();
  });

  it("asks after a failure, and moves only when a choice is made", async () => {
    await show(plan());
    await press("Start change");
    await press("Start step");
    await press("Failed");
    expect(host.querySelector(".runbook-run-step h3")?.textContent).toBe("Pre-check 1");
    await press("Try this step again");
    expect(latest.steps[0]).toMatchObject({ status: "In progress", finished: "" });
    await press("Failed");
    await press("Go to rollback");
    expect(host.querySelector(".runbook-run-step h3")?.textContent).toBe("Rollback 1");
    expect(latest.steps[2]?.started).toBe("");
  });

  it("finishes with an outcome, and offers to reopen", async () => {
    await show(plan());
    await press("Start change");
    await press("Finish change");
    expect(document.body.textContent).toContain("2 steps have no result");
    await act(async () => document.querySelector<HTMLFormElement>('[role="dialog"] form, form[role="dialog"]')!.requestSubmit());
    expect(latest.fields).toMatchObject({ actualEnd: "2026-03-08 06:50", outcome: "Successful", state: "Review" });
    await press("Reopen change");
    expect(latest.fields).toMatchObject({ actualEnd: "", state: "Implement" });
  });

  it("names this computer's zone for an unknown one, and fills it in", async () => {
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await show(plan("Eastern"));
    expect(host.textContent).toContain("“Eastern” is not a time zone name");
    await press(`Set the time zone to ${own}`);
    expect(latest.fields.timeZone).toBe(own);
  });

  it("records nothing when read-only", async () => {
    await show(plan(), true);
    expect(button("Start change")?.disabled).toBe(true);
    expect([...host.querySelectorAll("textarea")].every((item) => item.readOnly)).toBe(true);
  });

  it("puts planned against actual time in PDF, Print, and Share", () => {
    const doc = plan();
    doc.hiddenColumns = [];
    doc.steps[0] = { ...doc.steps[0]!, started: "2026-07-01 22:00", finished: "2026-07-01 22:07" };
    const rows = runbookPdfRows(doc);
    expect(rows[1]![rows[0]!.indexOf("Actual (min)")]).toBe("7");
    expect(rows[1]![rows[0]!.indexOf("Duration (min)")]).toBe("5");
    expect(runbookShareSections(doc).at(-1)!.table[0]).toContain("Actual (min)");
  });
});
