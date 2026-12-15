/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { CableFromData } from "../src/cable/CableFromData";
import { GenerateWizard } from "../src/components/GenerateWizard";
import { initialWizardState, wizardReducer, type TranslatorChoice, type WizardState } from "../src/lib/generateWizard";

const translators: TranslatorChoice[] = [
  { id: "nautobot", name: "Nautobot", formatHint: "Saved Nautobot REST export", placeholder: "{}", acceptedExtensions: [".json"] },
  { id: "plain", name: "Plain notes", formatHint: "A text export", placeholder: "notes" },
];

describe("upload file types", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  function renderWizard(state: WizardState) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const dispatch = (action: Parameters<typeof wizardReducer>[1]) => {
      state = wizardReducer(state, action);
      paint();
    };
    function paint() {
      act(() => {
        root?.render(
          <GenerateWizard
            state={state}
            dispatch={dispatch}
            busy={false}
            translators={translators}
            onInspect={() => undefined}
            onCreate={() => undefined}
          />,
        );
      });
    }
    paint();
    return {
      choose(value: string) {
        const select = document.querySelector<HTMLSelectElement>("#generate-format");
        if (!select) throw new Error("missing source");
        act(() => {
          select.value = value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
      },
    };
  }

  function upload() {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Upload data file"]');
    const label = document.getElementById(input?.getAttribute("aria-describedby") ?? "");
    return { input, text: label?.textContent ?? "" };
  }

  it("lists built-in types, Auto-detect, and a translator, and the chooser matches", () => {
    const page = renderWizard(initialWizardState(""));
    expect(upload().text).toBe("Upload a file (supported file types: .csv, .json, .network.json, .cdp, .txt, .lldp, .route, .arpmac)");
    expect(upload().input?.accept).toBe(".csv,.json,.network.json,.cdp,.txt,.lldp,.route,.arpmac,text/csv,application/json,text/plain");
    expect(upload().input?.getAttribute("aria-label")).toBe("Upload data file");
    expect(upload().text).not.toMatch(/text\/|application\//);

    page.choose("csv");
    expect(upload().text).toBe("Upload a file (supported file types: .csv)");
    expect(upload().input?.accept).toBe(".csv,text/csv");

    page.choose("cdp");
    expect(upload().text).toBe("Upload a file (supported file types: .cdp, .txt)");
    expect(upload().input?.accept).toBe(".cdp,.txt,text/plain");

    page.choose("route");
    expect(upload().text).toBe("Upload a file (supported file types: .route, .txt)");
    expect(upload().input?.accept).toBe(".route,.txt,text/plain");

    page.choose("translator:nautobot");
    expect(upload().text).toBe("Upload a file (supported file types: .json)");
    expect(upload().input?.accept).toBe(".json,application/json");

    page.choose("translator:plain");
    expect(upload().text).toBe("Upload a file (supported file types: .txt)");
    expect(upload().input?.accept).toBe(".txt,text/plain");
  });

  it("lists cable source types on the upload box", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <CableFromData onDraft={() => undefined} />
        </MemoryRouter>,
      );
    });
    const pick = (title: string) => {
      const button = [...document.querySelectorAll(".cable-source")].find((item) => item.textContent?.includes(title));
      act(() => {
        button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      const next = [...document.querySelectorAll("button")].find((item) => item.textContent === "Continue");
      act(() => {
        next?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    pick("Cable labels");
    expect(upload().text).toBe("Upload a file (supported file types: .txt)");
    expect(upload().input?.accept).toBe(".txt,text/plain");
    act(() => {
      [...document.querySelectorAll("button")].find((item) => item.textContent === "Back")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    pick("NetBox cable export");
    expect(upload().text).toBe("Upload a file (supported file types: .json, .csv)");
    expect(upload().input?.accept).toBe(".json,.csv,application/json,text/csv");
    expect(upload().input?.getAttribute("aria-label")).toBe("Upload data file");
  });
});
