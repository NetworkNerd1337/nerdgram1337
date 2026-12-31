import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createCommand, DEFAULT_KEY_SIZE, GUIDE_FOLDER, KEY_SIZES, openFolderCommand, parseGuideNames, parseNames, requestCommand, trustCommands, type GuideSystem, type KeySize } from "../lib/httpsGuide";
import { detectPlatform } from "../lib/shortcut";
import { CommandBlock } from "./CommandBlock";
import { DialogHeader } from "./DialogHeader";
import { DocsLink } from "./DocsLink";
import { useCloseOnEscape } from "./useCloseOnEscape";

const SYSTEMS: { id: GuideSystem; label: string }[] = [
  { id: "mac", label: "macOS" },
  { id: "windows", label: "Windows" },
  { id: "linux", label: "Linux" },
];

function currentSystem(): GuideSystem {
  const { system } = detectPlatform(navigator.userAgent, navigator.maxTouchPoints);
  return system === "mac" || system === "windows" ? system : "linux";
}

function currentName(): string {
  const host = window.location.hostname.replace(/^\[(.*)\]$/, "$1");
  return host === "localhost" || host.startsWith("127.") || host === "::1" ? "" : host;
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      <h4>{title}</h4>
      {children}
    </li>
  );
}

function FileTo({ name, target, keep = false }: { name: string; target: string; keep?: boolean }) {
  return (
    <div className={keep ? "https-map-row is-kept" : "https-map-row"}>
      <span className="https-map-file">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></svg>
        <code>{name}</code>
      </span>
      <svg className="https-map-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {keep ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 12h15m-5-5 5 5-5 5" />}
      </svg>
      <span>{target}</span>
    </div>
  );
}

/** The files, where they go, and what each part trusts. Colors come from the theme. */
function Overview({ windows }: { windows: boolean }) {
  return (
    <ol className="https-flow" aria-label="How it works">
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 5h18v11H3zM8 20h8M12 16v4" /><path d="m7 9 2 1.8L7 12.6M11.5 12.6H15" /></svg>
        <strong>Make</strong>
        <span>{windows ? "PowerShell" : "The terminal"} on the NerdGram machine makes the files.</span>
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 15V4m-4 4 4-4 4 4" /><path d="M4 14v6h16v-6" /></svg>
        <strong>Upload</strong>
        <span>Settings takes them and turns on HTTPS.</span>
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></svg>
        <strong>Trust</strong>
        <span>Each device trusts your CA certificate once.</span>
      </li>
    </ol>
  );
}

export function HttpsGuide({ docker = false, byHand = docker, onClose }: { docker?: boolean; /** Settings cannot keep a key here, so a signing request is made in a terminal. */ byHand?: boolean; onClose: () => void }) {
  const ids = useId();
  const [system, setSystem] = useState<GuideSystem>(currentSystem);
  const [typed, setTyped] = useState(currentName);
  const { names, invalid } = useMemo(() => parseGuideNames(typed), [typed]);
  const wanted = useMemo(() => parseNames(typed).names, [typed]);
  const [bits, setBits] = useState<KeySize>(DEFAULT_KEY_SIZE);
  const windows = system === "windows";
  useCloseOnEscape(onClose);

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = SYSTEMS.findIndex((item) => item.id === system);
    const next = SYSTEMS[(at + step + SYSTEMS.length) % SYSTEMS.length]!;
    setSystem(next.id);
    document.getElementById(`${ids}-tab-${next.id}`)?.focus();
  };

  // A portal, because a click inside a settings card also moves the page to that card.
  return createPortal(
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal https-guide" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`} onClick={(event) => event.stopPropagation()}>
        <DialogHeader title="Get a certificate" titleId={`${ids}-title`} onClose={onClose} />
        <div className="modal-scroll">
          <p>
            Does your company issue certificates? Ask for a server certificate for this machine, its private key, and the
            CA certificate, and skip to step 4. Otherwise make your own here. Nothing has to be installed on macOS or Windows.
            {byHand ? " To have an authority sign one, see the end of this guide." : " To have an authority sign one, close this and choose Create a signing request (CSR)."}
            {docker ? "" : " To skip all of this and accept a browser warning instead, close this and choose Let NerdGram make one."}
          </p>
          <Overview windows={windows} />
          <div className="runbook-view-tabs" role="tablist" aria-label="Operating system of the NerdGram machine">
            {SYSTEMS.map((item) => (
              <button
                key={item.id}
                id={`${ids}-tab-${item.id}`}
                type="button"
                role="tab"
                autoFocus={item.id === system}
                aria-selected={system === item.id}
                aria-controls={`${ids}-panel`}
                tabIndex={system === item.id ? 0 : -1}
                className={system === item.id ? "btn btn-ghost is-selected" : "btn btn-ghost"}
                onClick={() => setSystem(item.id)}
                onKeyDown={onTabKey}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div id={`${ids}-panel`} role="tabpanel" aria-labelledby={`${ids}-tab-${system}`}>
            <ol className="https-steps">
              <Step title="Say how people open NerdGram">
                <label htmlFor={`${ids}-names`}>Names and addresses, separated by commas</label>
                <input
                  id={`${ids}-names`}
                  type="text"
                  value={typed}
                  placeholder="nerdgram.example, 192.168.1.10"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={invalid.length > 0}
                  aria-describedby={`${ids}-names-help`}
                  onChange={(event) => setTyped(event.target.value)}
                />
                <p id={`${ids}-names-help`} className={invalid.length > 0 ? "update-error" : "https-help"} role={invalid.length > 0 ? "alert" : undefined}>
                  {invalid.length > 0
                    ? `Not a name or address, so it is left out: ${invalid.join(", ")}`
                    : "Leave it empty for this machine only. localhost is always included."}
                </p>
                <label htmlFor={`${ids}-bits`}>Key size</label>
                <select id={`${ids}-bits`} value={bits} aria-describedby={`${ids}-bits-help`} onChange={(event) => setBits(KEY_SIZES.find((size) => String(size) === event.target.value) ?? DEFAULT_KEY_SIZE)}>
                  {KEY_SIZES.map((size) => <option key={size} value={size}>RSA {size} bits</option>)}
                </select>
                <p id={`${ids}-bits-help`} className="https-help">
                  {bits === 8192 ? "Making keys this large can take a few minutes, and each connection starts a little slower." : "Larger keys are stronger, and every size here works in current browsers."}
                </p>
              </Step>
              <Step title={windows ? "Run this in PowerShell" : "Run this in a terminal"}>
                <p>
                  {system === "mac"
                    ? "Open Terminal from Applications, Utilities. Copy, paste, and press Return."
                    : windows
                      ? "Search for PowerShell in the Start menu. Copy, paste, and press Enter. It asks you to choose a password. An administrator window is not needed."
                      : "Copy, paste, and press Enter. It uses openssl, which most Linux systems already have."}
                </p>
                <CommandBlock key={`${system}-${bits}-${names.join()}`} {...createCommand(system, names, bits)} />
              </Step>
              <Step title="Find the files">
                <p>They are in the <code>{GUIDE_FOLDER}</code> folder in your home folder.</p>
                <CommandBlock key={system} {...openFolderCommand(system)} />
              </Step>
              <Step title={docker ? "Give the files to the container" : "Upload them in Settings, HTTPS"}>
                {docker ? (
                  <p>Mount the folder, set the variables, then replace the container. Stop and start is not enough. <strong>HTTPS for NerdGram</strong> has the commands. <DocsLink href="/docs/docs/https.md#docker">HTTPS in Docker</DocsLink></p>
                ) : (
                  <p>Under What do you have, pick <strong>{windows ? "One PFX file with both" : "A certificate and a private key"}</strong>.{windows ? " Then type the password you chose." : ""} HTTPS starts at once, without a restart.</p>
                )}
                <div className="https-map">
                  {windows ? (
                    <FileTo name="server.pfx" target={docker ? "NERDGRAM_TLS_PFX" : "PFX file"} />
                  ) : (
                    <>
                      <FileTo name="server.crt" target={docker ? "NERDGRAM_TLS_CERT" : "Identity certificate"} />
                      <FileTo name="server.key" target={docker ? "NERDGRAM_TLS_KEY" : "Private key"} />
                    </>
                  )}
                  <FileTo name={windows ? "ca.cer" : "ca.crt"} target={docker ? "NERDGRAM_TLS_CA" : "CA certificate"} />
                  {windows ? null : <FileTo keep name="ca.key" target="Keep it here. Never upload or share it" />}
                </div>
              </Step>
              <Step title="Trust the CA certificate on each device">
                <p>
                  Do this on every device that opens NerdGram, this one included, or the browser shows a warning. Copy only{" "}
                  <code>{windows ? "ca.cer" : "ca.crt"}</code> to it, open a {windows ? "PowerShell window" : "terminal"} in that folder, and run this.
                  A device with another system uses the command from its tab.
                </p>
                {trustCommands(system).map((item) => <CommandBlock key={item.command} {...item} />)}
                <p className="https-help">
                  {system === "linux"
                    ? "Chrome and Firefox on Linux keep their own list. Import ca.crt in the browser's settings, under Certificates, Authorities."
                    : windows
                      ? "Windows asks you to confirm. Restart the browser afterward."
                      : "macOS asks for your password. Restart the browser afterward."}
                </p>
              </Step>
            </ol>
            <p className="https-help">
              This certificate lasts two years. To renew it, run step 2 again and upload the new files. It reuses the same CA, so devices keep trusting it.
            </p>
            {byHand ? (
              <section className="https-by-hand" aria-labelledby={`${ids}-by-hand`}>
                <h4 id={`${ids}-by-hand`}>Have an authority sign it instead</h4>
                <p>
                  This makes a private key and a signing request (CSR) for the names in step 1. Public authorities refuse localhost, private addresses, and
                  internal names, so nothing is added to them.{windows ? " On Windows, run it in Git Bash or WSL, because it uses openssl." : ""}
                </p>
                <CommandBlock key={`csr-${bits}-${wanted.join()}`} {...requestCommand(wanted, bits)} />
                <p>
                  Send <code>request.csr</code> to the authority. Keep <code>request.key</code>, because the certificate only works with it. When the certificate comes
                  back, use it for <code>NERDGRAM_TLS_CERT</code>, <code>request.key</code> for <code>NERDGRAM_TLS_KEY</code>, and the CA chain for <code>NERDGRAM_TLS_CA</code>.
                </p>
              </section>
            ) : null}
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
