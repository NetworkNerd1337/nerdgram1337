/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEscalateToRunbook } from "../src/hooks/useEscalateToRunbook";
import { setCableLeaveFlush } from "../src/lib/cableLeave";
import { emptyRunbook, type RunbookDocument } from "../../server/src/runbooks/model.ts";
import type { RunbookNewState } from "../src/pages/RunbookNewPage";

let root: Root | null = null;
const draft: RunbookDocument = emptyRunbook("Lab change");

function Editor({ onBlocked }: { onBlocked: (message: string) => void }) {
  const escalate = useEscalateToRunbook("Sites/Lab.racks.json", onBlocked);
  return (
    <button type="button" id="escalate" onClick={() => escalate(draft)}>
      Escalate to change runbook
    </button>
  );
}

function NewPage() {
  const state = useLocation().state as RunbookNewState;
  return (
    <p id="new-page" data-folder={state.folder} data-from={state.escalatedFrom} data-name={state.runbook?.name}>
      new runbook
    </p>
  );
}

async function clickEscalate() {
  await act(async () => {
    document.getElementById("escalate")?.click();
    await Promise.resolve();
  });
}

async function mount(onBlocked: (message: string) => void) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/tools/racks/edit/Sites/Lab.racks.json"]}>
        <Routes>
          <Route path="/tools/runbooks/new" element={<NewPage />} />
          <Route path="*" element={<Editor onBlocked={onBlocked} />} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  setCableLeaveFlush(null);
});

describe("escalate from a tool editor", () => {
  it("saves open edits, then opens New change runbook in the document's folder", async () => {
    const flush = vi.fn(async () => true);
    setCableLeaveFlush(flush);
    const onBlocked = vi.fn();
    await mount(onBlocked);
    await clickEscalate();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(onBlocked).not.toHaveBeenCalled();
    const page = document.getElementById("new-page");
    expect(page?.dataset.folder).toBe("Sites");
    expect(page?.dataset.from).toBe("Sites/Lab.racks.json");
    expect(page?.dataset.name).toBe("Lab change");
  });

  it("stays in the editor when the open edits cannot be saved", async () => {
    setCableLeaveFlush(async () => false);
    const onBlocked = vi.fn();
    await mount(onBlocked);
    await clickEscalate();
    expect(onBlocked).toHaveBeenCalledWith("Save or undo the open edits, then escalate to a change runbook again.");
    expect(document.getElementById("new-page")).toBeNull();
    expect(document.getElementById("escalate")).not.toBeNull();
  });
});
