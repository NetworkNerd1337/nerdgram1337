/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExportFormatMenu } from "../src/components/LabExportGroup";

let root: Root | null = null;

function Harness({ lensName, onImage }: { lensName: string | null; onImage: (format: string) => void }) {
  const [useLens, setUseLens] = useState(false);
  return (
    <MemoryRouter>
      <ExportFormatMenu exporters={[]} enabled onImage={onImage} onLab={() => undefined} lensName={lensName} useLens={useLens} onUseLens={setUseLens} />
    </MemoryRouter>
  );
}

function mount(lensName: string | null, onImage: (format: string) => void = () => undefined) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(<Harness lensName={lensName} onImage={onImage} />));
  act(() => {
    host.querySelector("button")?.click();
  });
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("Use current lens in the Export menu", () => {
  it("is not offered when the preview shows the whole diagram", () => {
    const host = mount(null);
    expect(host.querySelector("[data-testid='export-use-lens']")).toBeNull();
  });

  it("is off by default, names the lens, and toggles without closing the menu", () => {
    const onImage = vi.fn();
    const host = mount("WAN lens", onImage);
    const item = host.querySelector<HTMLButtonElement>("[data-testid='export-use-lens']");
    expect(item?.getAttribute("role")).toBe("menuitemcheckbox");
    expect(item?.getAttribute("aria-checked")).toBe("false");
    expect(item?.textContent).toContain("Use current lens");
    expect(item?.textContent).toContain("WAN lens");
    act(() => item?.click());
    const checked = host.querySelector<HTMLButtonElement>("[data-testid='export-use-lens']");
    expect(checked?.getAttribute("aria-checked")).toBe("true");
    expect(host.querySelector("[role='menu']")).not.toBeNull();
    expect(onImage).not.toHaveBeenCalled();
  });
});
