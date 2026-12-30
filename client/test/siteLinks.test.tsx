/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteCrossLink, SiteLinkResult } from "../../server/src/sites/crossLinks.ts";
import { emptySite } from "../../server/src/sites/model.ts";
import { dismissedLinks, dismissLinks, linkKey, unlinkedCount } from "../src/sites/linkNotice";
import { SiteLinksDialog } from "../src/sites/SiteLinksDialog";

const linkSiteDocuments = vi.hoisted(() => vi.fn<(doc: unknown, links: unknown) => Promise<SiteLinkResult>>());
vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return { ...actual, api: { ...actual.api, linkSiteDocuments } };
});

const plan = { from: "Lab.ipplan.json", fromName: "Lab plan", fromKind: "ipplans" as const };
const hall = { to: "Hall.racks.json", toName: "Hall", toKind: "racks" as const };
const unlinked: SiteCrossLink[] = [
  { ...plan, ...hall, checks: "Management addresses", match: "1 of 2 management addresses in the plan", suggested: true },
  { from: "Core.mmd", fromName: "Core", fromKind: "diagrams", ...hall, checks: "Device tags", match: "3 device names match", suggested: false, reason: "It changes the diagram." },
];

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  linkSiteDocuments.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name) as HTMLButtonElement;
const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];

async function show(onLinked = vi.fn<() => void>()) {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <SiteLinksDialog doc={emptySite("Lab")} unlinked={unlinked} onLinked={onLinked} onClose={() => {}} />
      </MemoryRouter>,
    ),
  );
  return onLinked;
}

describe("site package links", () => {
  it("checks only suggested links, says why the others are not, and needs one", async () => {
    await show();
    expect(boxes().map((box) => box.checked)).toEqual([true, false]);
    expect(document.body.textContent).toContain("It changes the diagram.");
    expect(document.body.textContent).toContain("Saved in Lab plan");
    await act(async () => boxes()[0]!.click());
    expect(button("Link documents").disabled).toBe(true);
    expect(linkSiteDocuments).not.toHaveBeenCalled();
  });

  it("sends the checked links, then lists what was made, skipped, and found", async () => {
    linkSiteDocuments.mockResolvedValue({
      linked: [{ from: plan.from, to: hall.to }],
      skipped: [{ path: "Core.mmd", reason: "Someone is editing it." }],
      problems: [{ path: hall.to, name: "Hall", count: 2 }],
    });
    const onLinked = await show();
    await act(async () => boxes()[1]!.click());
    await act(async () => button("Link documents").click());
    expect(linkSiteDocuments.mock.lastCall![1]).toEqual(unlinked.map(({ from, to }) => ({ from, to })));
    expect(onLinked).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain("Made 1 link");
    expect(document.body.textContent).toContain("Core. Someone is editing it.");
    expect(document.body.textContent).toContain("Hall: 2 problems");
    expect(document.querySelector('a[href*="Hall.racks.json"]')).not.toBeNull();
  });

  it("keeps the dialog open with the error when the request fails", async () => {
    linkSiteDocuments.mockRejectedValue(new Error("The server is not there."));
    const onLinked = await show();
    await act(async () => button("Link documents").click());
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("The server is not there.");
    expect(onLinked).not.toHaveBeenCalled();
  });

  it("remembers dismissed links for each package", () => {
    expect(unlinkedCount(unlinked)).toBe(3);
    dismissLinks("A.site.json", unlinked.slice(0, 1));
    expect([...dismissedLinks("A.site.json")]).toEqual([linkKey(unlinked[0]!)]);
    expect(dismissedLinks("B.site.json").size).toBe(0);
    localStorage.setItem("nerdgram.siteLinks.dismissed", "{bad");
    expect(dismissedLinks("A.site.json").size).toBe(0);
  });
});
