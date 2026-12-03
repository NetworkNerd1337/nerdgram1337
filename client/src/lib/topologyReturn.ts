/**
 * Return from the topology tab to the editor that opened it.
 * A live editor is focused and this tab closes. Otherwise this tab becomes the editor.
 * Closing is what avoids the "open in another window" lock note.
 */

export const TOPOLOGY_EDITOR_CHANNEL = "nerdgram.topology.editor";
export const TOPOLOGY_EDITOR_TIMEOUT_MS = 250;

export type TopologyEditorMessage = {
  type: "ping" | "pong" | "focus";
  path: string;
  id: string;
};

export type EditorBus = {
  postMessage(data: TopologyEditorMessage): void;
  close(): void;
  onmessage: ((event: { data: TopologyEditorMessage }) => void) | null;
};

export type OpenerTab = {
  closed: boolean;
  focus?: () => void;
  location: { origin: string; pathname: string };
};

export function editorHref(diagramPath: string): string {
  const encoded = diagramPath
    .split("/")
    .filter((part) => part.length > 0)
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `/edit/${encoded}`;
}

/** True when the opener tab is still this origin and still showing this diagram. */
export function openerStillEditing(opener: OpenerTab | null, origin: string, diagramPath: string): boolean {
  if (!opener || opener.closed) return false;
  try {
    if (opener.location.origin !== origin) return false;
    return pathnameIsEditor(opener.location.pathname, diagramPath);
  } catch {
    return false;
  }
}

export function pathnameIsEditor(pathname: string, diagramPath: string): boolean {
  const prefix = "/edit/";
  if (!pathname.startsWith(prefix)) return false;
  try {
    const decoded = pathname
      .slice(prefix.length)
      .split("/")
      .map((part) => decodeURIComponent(part))
      .join("/");
    return decoded === diagramPath;
  } catch {
    return false;
  }
}

/** Editor tab: answer pings for this diagram and focus when asked. */
export function listenForTopologyEditor(path: string, openChannel: () => EditorBus | null, focus: () => void): () => void {
  const channel = openChannel();
  if (!channel) return () => undefined;
  channel.onmessage = (event) => {
    const data = event.data;
    if (!data || data.path !== path) return;
    if (data.type !== "ping" && data.type !== "focus") return;
    if (data.type === "focus") focus();
    channel.postMessage({ type: "pong", path, id: data.id });
  };
  return () => {
    channel.onmessage = null;
    channel.close();
  };
}

export function openTopologyEditorChannel(): EditorBus | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    const channel = new BroadcastChannel(TOPOLOGY_EDITOR_CHANNEL);
    let handler: EditorBus["onmessage"] = null;
    return {
      postMessage(data) {
        channel.postMessage(data);
      },
      close() {
        handler = null;
        channel.onmessage = null;
        channel.close();
      },
      set onmessage(value) {
        handler = value;
        channel.onmessage = value ? (event) => handler?.({ data: event.data as TopologyEditorMessage }) : null;
      },
      get onmessage() {
        return handler;
      },
    };
  } catch {
    return null;
  }
}

function messageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `topo-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** True when some editor tab for this diagram answers. */
export function pingTopologyEditor(path: string, openChannel: () => EditorBus | null, timeoutMs: number): Promise<boolean> {
  const channel = openChannel();
  if (!channel) return Promise.resolve(false);
  const id = messageId();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (found: boolean) => {
      if (settled) return;
      settled = true;
      channel.onmessage = null;
      channel.close();
      resolve(found);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    channel.onmessage = (event) => {
      const data = event.data;
      if (!data || data.type !== "pong" || data.id !== id || data.path !== path) return;
      clearTimeout(timer);
      finish(true);
    };
    try {
      channel.postMessage({ type: "ping", path, id });
    } catch {
      clearTimeout(timer);
      finish(false);
    }
  });
}

export function askTopologyEditorToFocus(path: string, openChannel: () => EditorBus | null): void {
  const channel = openChannel();
  if (!channel) return;
  try {
    channel.postMessage({ type: "focus", path, id: messageId() });
  } catch {
    channel.close();
    return;
  }
  setTimeout(() => channel.close(), 400);
}

export type ReturnToEditorOptions = {
  diagramPath: string;
  opener: OpenerTab | null;
  origin: string;
  timeoutMs?: number;
  openChannel?: () => EditorBus | null;
  focusOpener: () => void;
  close: () => boolean;
  navigate: () => void;
};

/**
 * Focus the live editor and close this tab. Navigate here when no editor is
 * alive, or when the browser refuses to close the tab.
 */
export async function returnToEditor(options: ReturnToEditorOptions): Promise<"closed" | "navigated"> {
  const openChannel = options.openChannel ?? openTopologyEditorChannel;
  const openerLive = openerStillEditing(options.opener, options.origin, options.diagramPath);
  const answered = await pingTopologyEditor(options.diagramPath, openChannel, options.timeoutMs ?? TOPOLOGY_EDITOR_TIMEOUT_MS);
  if (!openerLive && !answered) {
    options.navigate();
    return "navigated";
  }
  if (openerLive) options.focusOpener();
  if (answered) askTopologyEditorToFocus(options.diagramPath, openChannel);
  if (options.close()) return "closed";
  options.navigate();
  return "navigated";
}
