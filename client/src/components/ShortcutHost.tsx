import { useEffect, useId, useState, useSyncExternalStore } from "react";
import {
  canUseShortcutFile,
  DEFAULT_ADDRESS,
  detectPlatform,
  installPromptReady,
  normalizeAddress,
  openedFromShortcut,
  openShortcutDialog,
  SHORTCUT_EVENT,
  SHORTCUT_NAME,
  shortcutFile,
  shortcutSteps,
  showInstallPrompt,
  subscribeInstallPrompt,
  type ShortcutFile,
} from "../lib/shortcut";
import { Modal } from "./Modal";
import { SettingsCard } from "./SettingsCard";

/** Opens the Add shortcut dialog from Settings, About, or the command palette. */
export function ShortcutHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHORTCUT_EVENT, show);
    return () => window.removeEventListener(SHORTCUT_EVENT, show);
  }, []);
  return open ? <ShortcutDialog onClose={() => setOpen(false)} /> : null;
}

// The cable map helper does the same, but importing it here would load the cable map code on every page.
function saveFile(file: ShortcutFile): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

export function ShortcutButton() {
  return (
    <button type="button" className="btn btn-ghost" onClick={openShortcutDialog}>
      Add shortcut
    </button>
  );
}

export function ShortcutSettings() {
  return (
    <SettingsCard id="shortcut" title="Shortcut" summary="Open NerdGram from the desktop, Dock, or Home Screen.">
      <p>
        Add an icon that opens NerdGram at the address you are using now. NerdGram still has to be running. If you
        change its host or port, create the shortcut again.
      </p>
      <ShortcutButton />
    </SettingsCard>
  );
}

function ShortcutDialog({ onClose }: { onClose: () => void }) {
  const addressId = useId();
  const [platform] = useState(() => detectPlatform(navigator.userAgent, navigator.maxTouchPoints));
  const [fromShortcut] = useState(openedFromShortcut);
  const canInstall = useSyncExternalStore(subscribeInstallPrompt, installPromptReady, () => false);
  const [address, setAddress] = useState(() => window.location.origin);
  const [notice, setNotice] = useState<string | null>(null);
  const [installed, setInstalled] = useState(false);
  const steps = shortcutSteps(platform);
  const hasFile = canUseShortcutFile(platform);
  const target = normalizeAddress(address);

  const install = async () => {
    setNotice(null);
    try {
      if (!(await showInstallPrompt())) return;
      setInstalled(true);
      setNotice(`${SHORTCUT_NAME} was added.`);
    } catch {
      setNotice("The browser could not add it. Use the steps instead.");
    }
  };

  const download = () => {
    if (!target) return;
    const file = shortcutFile(platform.system, target);
    saveFile(file);
    setNotice(`${file.name} was sent to your downloads. Move it to your desktop.`);
  };

  return (
    <Modal
      title="Add shortcut"
      className="shortcut-modal"
      confirmLabel="Close"
      showCancel={false}
      footer={
        <p className="shortcut-status" role="status">
          {notice}
        </p>
      }
      onClose={onClose}
      onConfirm={onClose}
    >
      <div className="shortcut-body">
        <div className="shortcut-preview">
          <img src="/branding/icon-192.png" alt="" width={48} height={48} />
          <div>
            <strong>{SHORTCUT_NAME}</strong>
            <span>{window.location.origin}</span>
          </div>
        </div>
        <p>A shortcut opens NerdGram in one step. NerdGram still has to be running.</p>
        {fromShortcut ? <p>This window was opened from a NerdGram shortcut.</p> : null}

        {canInstall ? (
          <section>
            <h4>Add from this browser</h4>
            <p>Your browser asks you to confirm, then adds the icon. NerdGram opens in its own window.</p>
            <button type="button" className="btn btn-primary" data-autofocus onClick={() => void install()}>
              Install {SHORTCUT_NAME}
            </button>
          </section>
        ) : steps && !fromShortcut && !installed ? (
          <section>
            <h4>{steps.title}</h4>
            <ol>
              {steps.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        ) : null}

        {hasFile ? (
          <section>
            <h4>Download a shortcut file</h4>
            <p>The file opens NerdGram in your default browser. It has a plain icon, not the NerdGram one.</p>
            <label htmlFor={addressId}>Address</label>
            <input
              id={addressId}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                // Enter would close the dialog.
                event.preventDefault();
                download();
              }}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={target === null}
              aria-describedby={`${addressId}-help`}
            />
            {target === null ? (
              <p className="shortcut-error" role="alert">
                Enter an http or https address, such as {DEFAULT_ADDRESS}.
              </p>
            ) : null}
            <button type="button" className="btn btn-ghost" disabled={target === null} onClick={download}>
              Download shortcut
            </button>
          </section>
        ) : null}

        <p id={`${addressId}-help`} className="shortcut-note">
          The default address is <code>{DEFAULT_ADDRESS}</code>.{" "}
          {hasFile
            ? "If NerdGram uses another host or port, change the address above before you download. "
            : ""}
          If you change the host or port later, create the shortcut again.
        </p>
      </div>
    </Modal>
  );
}
