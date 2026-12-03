import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  askTopologyEditorToFocus,
  editorHref,
  listenForTopologyEditor,
  openerStillEditing,
  pathnameIsEditor,
  returnToEditor,
  type EditorBus,
  type OpenerTab,
  type TopologyEditorMessage,
} from "../src/lib/topologyReturn";

function channelHub(): () => EditorBus {
  const listeners: (((event: { data: TopologyEditorMessage }) => void) | null)[] = [];
  return () => {
    let handler: ((event: { data: TopologyEditorMessage }) => void) | null = null;
    return {
      postMessage(data) {
        const snapshot = listeners.filter((item) => item && item !== handler);
        queueMicrotask(() => {
          for (const other of snapshot) other?.({ data });
        });
      },
      close() {
        const index = listeners.indexOf(handler);
        if (index >= 0) listeners.splice(index, 1);
        handler = null;
      },
      set onmessage(value) {
        if (handler) {
          const index = listeners.indexOf(handler);
          if (index >= 0) listeners.splice(index, 1);
        }
        handler = value;
        if (value) listeners.push(value);
      },
      get onmessage() {
        return handler;
      },
    };
  };
}

function opener(pathname: string, origin = "http://127.0.0.1:5173"): OpenerTab {
  return { closed: false, location: { origin, pathname }, focus: vi.fn() };
}

describe("topology return", () => {
  it("recognizes the editor address, including encoded names", () => {
    expect(editorHref("Sites/Campus.mmd")).toBe("/edit/Sites/Campus.mmd");
    expect(editorHref("Sites/My Campus.mmd")).toBe("/edit/Sites/My%20Campus.mmd");
    expect(pathnameIsEditor("/edit/Sites/My%20Campus.mmd", "Sites/My Campus.mmd")).toBe(true);
    expect(pathnameIsEditor("/dashboard", "Sites/Campus.mmd")).toBe(false);
  });

  it("treats a closed, cross-origin, or navigated opener as gone", () => {
    const origin = "http://127.0.0.1:5173";
    expect(openerStillEditing(null, origin, "Campus.mmd")).toBe(false);
    expect(openerStillEditing({ ...opener("/edit/Campus.mmd"), closed: true }, origin, "Campus.mmd")).toBe(false);
    expect(openerStillEditing(opener("/edit/Campus.mmd", "https://other.example"), origin, "Campus.mmd")).toBe(false);
    expect(openerStillEditing(opener("/"), origin, "Campus.mmd")).toBe(false);
    expect(
      openerStillEditing(
        {
          closed: false,
          get location(): OpenerTab["location"] {
            throw new Error("cross-origin");
          },
        },
        origin,
        "Campus.mmd",
      ),
    ).toBe(false);
    expect(openerStillEditing(opener("/edit/Campus.mmd"), origin, "Campus.mmd")).toBe(true);
  });

  it("focuses the opener and closes the view tab when that editor is still open", async () => {
    const tab = opener("/edit/Campus.mmd");
    const focusOpener = vi.fn();
    const navigate = vi.fn();
    const result = await returnToEditor({
      diagramPath: "Campus.mmd",
      opener: tab,
      origin: "http://127.0.0.1:5173",
      openChannel: () => null,
      focusOpener,
      close: () => true,
      navigate,
    });
    expect(result).toBe("closed");
    expect(focusOpener).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("navigates in place when no editor answers and does not close the only tab", async () => {
    const navigate = vi.fn();
    const close = vi.fn(() => true);
    const result = await returnToEditor({
      diagramPath: "Campus.mmd",
      opener: null,
      origin: "http://127.0.0.1:5173",
      openChannel: () => null,
      focusOpener: () => undefined,
      close,
      navigate,
    });
    expect(result).toBe("navigated");
    expect(close).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("closes after a handshake when the opener is missing, and navigates if close is refused", async () => {
    const open = channelHub();
    const editorFocus = vi.fn();
    const stop = listenForTopologyEditor("Campus.mmd", open, editorFocus);
    const closed = await returnToEditor({
      diagramPath: "Campus.mmd",
      opener: null,
      origin: "http://127.0.0.1:5173",
      timeoutMs: 200,
      openChannel: open,
      focusOpener: () => undefined,
      close: () => true,
      navigate: () => undefined,
    });
    expect(closed).toBe("closed");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(editorFocus).toHaveBeenCalled();

    const navigate = vi.fn();
    const refused = await returnToEditor({
      diagramPath: "Campus.mmd",
      opener: null,
      origin: "http://127.0.0.1:5173",
      timeoutMs: 200,
      openChannel: open,
      focusOpener: () => undefined,
      close: () => false,
      navigate,
    });
    expect(refused).toBe("navigated");
    expect(navigate).toHaveBeenCalledOnce();
    stop();
  });

  it("asks the editor to focus on the same channel the editor is listening to", async () => {
    const open = channelHub();
    const editorFocus = vi.fn();
    const stop = listenForTopologyEditor("Net/Core.mmd", open, editorFocus);
    askTopologyEditorToFocus("Other.mmd", open);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(editorFocus).not.toHaveBeenCalled();
    askTopologyEditorToFocus("Net/Core.mmd", open);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(editorFocus).toHaveBeenCalledOnce();
    stop();
  });

  it("opens the topology tab with an opener the view can focus", () => {
    const source = readFileSync(path.resolve("src/pages/EditorPage.tsx"), "utf8");
    expect(source).toContain('window.open(href, "_blank")');
    expect(source).not.toContain('window.open(href, "_blank", "noopener")');
    expect(source).toContain("listenForTopologyEditor");
  });
});
