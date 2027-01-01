/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DiskUse, StorageReport } from "../src/types";

const calls = vi.hoisted(() => ({
  storage: vi.fn(),
  storageRemote: vi.fn(),
  previewThinHistory: vi.fn(),
  thinHistory: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock("../src/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api")>();
  const { confirm: _confirm, ...api } = calls;
  return { ...actual, api: { ...actual.api, ...api } };
});
vi.mock("../src/lib/confirmChoice", () => ({ confirmChoice: calls.confirm }));
vi.mock("../src/components/CommandPalette", () => ({ CommandsButton: () => null }));
vi.mock("../src/components/WorkspaceSidebar", () => ({ WorkspaceSidebar: () => null }));

import { StorageMeter } from "../src/components/StorageMeter";
import { bytesText, diskLevel, diskNote, documentType, percentText, placeInText } from "../src/lib/storage";
import { loadStorage, resetStorageForTests } from "../src/lib/storageReport";
import { StoragePage } from "../src/pages/StoragePage";

const GB = 1024 ** 3;
const none = { bytes: 0, files: 0 };

function disk(over: Partial<DiskUse["fileSystem"]> = {}, freeBytes = 40 * GB): DiskUse {
  return {
    fileSystem: { type: "ext4", name: "ext4", place: "local", source: "/dev/sda1", mountPoint: "/", ...over },
    space: { totalBytes: 100 * GB, usedBytes: 100 * GB - freeBytes, freeBytes, reservedBytes: 0, level: "ok" },
  };
}

function report(over: Partial<StorageReport> = {}): StorageReport {
  return {
    measuredAt: "2026-12-31T12:00:00.000Z",
    canCleanUp: true,
    docker: false,
    disk: disk(),
    library: {
      folder: "/srv/maps",
      total: { bytes: 5000, files: 6 },
      onDiskBytes: 24576,
      documents: { diagrams: { bytes: 3000, files: 3 }, cablemaps: { bytes: 1000, files: 1 }, circuits: none, runbooks: none, racks: none, ipplans: none, sites: none, data: none, other: none },
      kept: { history: { bytes: 1000, files: 2 }, trash: none, previews: none, sync: none, settings: none },
      largest: [{ path: "Sites/Core.mmd", bytes: 2000 }],
      unreadable: 0,
    },
    sync: null,
    backups: null,
    ...over,
  };
}

describe("storage text", () => {
  it("writes sizes and shares that a person can read", () => {
    expect([0, 1, 1023, 1024, 1536, 1024 * 1024 - 1, 250 * GB].map(bytesText)).toEqual(["0 bytes", "1 byte", "1023 bytes", "1 KB", "1.5 KB", "1 MB", "250 GB"]);
    expect([percentText(0, 10), percentText(1, 100_000), percentText(1, 40), percentText(1, 2), percentText(99_999, 100_000), percentText(1, 0)]).toEqual([
      "0%",
      "under 0.1%",
      "2.5%",
      "50%",
      "over 99.9%",
      "0%",
    ]);
    expect(documentType("a/DC1.racks.json")).toEqual({ id: "racks", label: "Rack elevation" });
    expect(documentType("a/Core.mmd").label).toBe("Diagram");
  });

  it("never rounds up to a unit or a share that is not there", () => {
    expect([1023.4, 1023.7, 1023.96].map((kb) => bytesText(kb * 1024))).toEqual(["1023 KB", "1 MB", "1 MB"]);
    expect([percentText(996, 1000), percentText(4, 1000), percentText(986, 1000), percentText(7, 7)]).toEqual(["99.6%", "0.4%", "99%", "100%"]);
  });

  it("says that a folder from the host can be a network share, because Docker hides what it is", () => {
    const host = disk({ type: "fakeowner", name: "Docker Desktop file sharing", place: "host" });
    expect(diskNote(host, true)).toBe("Docker shares this folder from the host computer and does not say what it is stored on. It can be a network share.");
    expect(diskNote(host, false)).toContain("The virtual machine shares this folder");
    expect(placeInText(disk(), true)).toBe("disk of the Docker host");
  });

  it("warns about a disk that is nearly full or cannot be kept", () => {
    expect(diskLevel(disk())).toBe("ok");
    expect(diskLevel(disk({}, 5 * GB))).toBe("nearly");
    expect(diskLevel({ ...disk(), space: null })).toBe("ok");
    expect(diskNote(disk({ place: "container", name: "OverlayFS" }), true)).toContain("lost when the container is recreated");
    expect(diskNote(disk({ name: "exFAT" }), false)).toContain("exFAT does not support");
    expect(diskNote(disk(), false)).toBeNull();
  });
});

describe("Storage page and meter", () => {
  let root: Root | null = null;

  beforeEach(() => {
    resetStorageForTests();
    for (const mock of Object.values(calls)) mock.mockReset();
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  async function render(node: React.ReactNode) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root!.render(<MemoryRouter>{node}</MemoryRouter>));
  }
  const open = async (value: StorageReport) => {
    calls.storage.mockResolvedValue(value);
    await loadStorage();
    await render(<StoragePage />);
  };
  const card = (id: string) => document.querySelector<HTMLElement>(`[data-testid="storage-${id}"]`);
  const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name)!;

  it("shows the library's size and the free space in the sidebar, and nothing when it cannot be read", async () => {
    calls.storage.mockRejectedValueOnce(new Error("offline"));
    await render(<StorageMeter reloadKey={1} />);
    expect(document.querySelector("a")).toBeNull();
    calls.storage.mockResolvedValue(report({ disk: disk({}, 5 * GB) }));
    await act(async () => root!.render(<MemoryRouter><StorageMeter reloadKey={2} /></MemoryRouter>));
    const link = document.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/storage");
    expect(link.textContent).toContain("4.9 KB");
    expect(link.textContent).toContain("Nearly full, 5 GB free");
    expect([...link.querySelectorAll(".storage-part")].map((part) => part.getAttribute("data-part"))).toEqual(["diagrams", "cablemaps", "kept"]);
  });

  it("shows the disk apart from the library, and each type with its share", async () => {
    await open(report());
    expect(card("disk")!.textContent).toContain("40 GB free of 100 GB");
    expect(card("disk")!.textContent).toContain("ext4");
    const rows = [...card("library")!.querySelectorAll("tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["Diagrams", "3", "2.9 KB", "75%"],
      ["Cable maps", "1", "1000 bytes", "25%"],
      ["Version history", "2", "1000 bytes", "100%"],
    ]);
    expect(card("sync")).toBeNull();
    expect(card("backups")!.textContent).toContain("Set up backups");
    expect(card("largest")!.querySelector("a")!.getAttribute("href")).toBe("/edit/Sites/Core.mmd");
  });

  it("says why the files take more or less room than their sizes, and leaves the line out for an empty library", async () => {
    const value = report();
    await open(value);
    expect(card("library")!.textContent).toContain("take 24 KB on it, because a disk stores them in whole blocks");
    const show = async (library: Partial<StorageReport["library"]>) => {
      calls.storage.mockResolvedValue({ ...value, library: { ...value.library, ...library } });
      await act(async () => loadStorage(true));
    };
    await show({ onDiskBytes: 4096 });
    expect(card("library")!.textContent).toContain("take 4 KB on it, because the file system stores some of them in less room");
    await show({ total: none, onDiskBytes: 0, largest: [{ path: "Empty.mmd", bytes: 0 }] });
    expect(card("library")!.textContent).not.toMatch(/of the disk|on it/);
    expect(card("largest")).toBeNull();
  });

  it("names a network share, and shows the Git sync repository when sync is on", async () => {
    calls.storageRemote.mockResolvedValue({ bytes: 2048 });
    await open(
      report({
        disk: disk({ type: "cifs", name: "SMB", place: "network", source: "//nas.example/maps", mountPoint: "/mnt/maps" }),
        sync: { place: "GitHub", repository: "lab/maps", htmlUrl: "https://github.com/lab/maps", files: { bytes: 100, files: 2 }, history: { bytes: 300, files: 9 }, disk: null },
      }),
    );
    expect(card("disk")!.textContent).toContain("Network share");
    expect(card("disk")!.textContent).toContain("//nas.example/maps");
    expect(card("sync")!.textContent).toContain("lab/maps");
    expect(card("sync")!.textContent).toContain("2 KB, which GitHub updates now and then");
  });

  it("asks before it thins out history, and does nothing on Cancel", async () => {
    calls.previewThinHistory.mockResolvedValue({ revisions: 12, bytes: 4096, documents: 2, skipped: 1 });
    calls.thinHistory.mockResolvedValue({ revisions: 12, bytes: 4096, documents: 2, skipped: 1 });
    await open(report());
    calls.confirm.mockResolvedValueOnce(false);
    await act(async () => button("Thin out").click());
    expect(calls.previewThinHistory).toHaveBeenCalledWith(25);
    expect(calls.confirm.mock.calls[0]![0].message).toContain("12 old versions of 2 documents? This frees about 4 KB.");
    expect(calls.confirm.mock.calls[0]![0].message).toContain("1 open document is left alone.");
    expect(calls.thinHistory).not.toHaveBeenCalled();
    calls.confirm.mockResolvedValueOnce(true);
    await act(async () => button("Thin out").click());
    expect(calls.thinHistory).toHaveBeenCalledWith(25);
    expect(card("cleanup")!.querySelector("[role=status]")!.textContent).toBe("12 old versions deleted.");
  });

  it("offers a number of versions to keep only when there are earlier saves", async () => {
    const value = report();
    await open(value);
    const select = card("cleanup")!.querySelector("select")!;
    expect(select.disabled).toBe(false);
    await act(async () => {
      select.value = "5";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    calls.previewThinHistory.mockResolvedValue({ revisions: 0, bytes: 0, documents: 0, skipped: 0 });
    await act(async () => button("Thin out").click());
    expect(calls.previewThinHistory).toHaveBeenCalledWith(5);

    calls.storage.mockResolvedValue({ ...value, library: { ...value.library, kept: { ...value.library.kept, history: none } } });
    await act(async () => loadStorage(true));
    expect(card("cleanup")!.textContent).toContain("No earlier saves yet.");
    expect(card("cleanup")!.querySelector("select")).toBeNull();
    expect(button("Thin out").disabled).toBe(true);
  });

  it("turns clean-up off when the folder cannot be written", async () => {
    await open(report({ canCleanUp: false }));
    expect(card("cleanup")!.textContent).toContain("clean-up is off");
    for (const name of ["Empty trash", "Clear previews", "Thin out"]) expect(button(name).disabled).toBe(true);
  });
});
