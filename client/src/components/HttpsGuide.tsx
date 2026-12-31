import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createCommand, DEFAULT_KEY_SIZE, GUIDE_FOLDER, KEY_SIZES, openFolderCommand, parseGuideNames, parseNames, requestCommand, trustCommands, type GuideCommand, type GuideSystem, type KeySize } from "../lib/httpsGuide";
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
function Overview({ windows, byVariables }: { windows: boolean; byVariables: boolean }) {
  return (
    <ol className="https-flow" aria-label="How it works">
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 5h18v11H3zM8 20h8M12 16v4" /><path d="m7 9 2 1.8L7 12.6M11.5 12.6H15" /></svg>
        <strong>Make</strong>
        <span>{windows ? "PowerShell" : "The terminal"} on the NerdGram machine makes the files.</span>
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 15V4m-4 4 4-4 4 4" /><path d="M4 14v6h16v-6" /></svg>
        <strong>{byVariables ? "Name" : "Upload"}</strong>
        <span>{byVariables ? "Variables tell NerdGram where the files are." : "Settings takes them and turns on HTTPS."}</span>
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></svg>
        <strong>Trust</strong>
        <span>Each device trusts your CA certificate once.</span>
      </li>
    </ol>
  );
}

function RequestSteps({ docker, command, children }: { docker: boolean; command: GuideCommand; children: ReactNode }) {
  return (
    <>
      <p>
        An authority signs a certificate from a signing request (CSR). The request holds no secret. The private key stays with you, and the
        certificate only works with it.
      </p>
      <ol className="https-steps">
        <Step title="Say how people open NerdGram">{children}</Step>
        <Step title="Run this in a terminal">
          <p>It uses openssl, which macOS and most Linux systems already have. On Windows, run it in Git Bash or WSL. The files go in the <code>{GUIDE_FOLDER}</code> folder in your home folder.</p>
          <CommandBlock key={command.command} {...command} />
        </Step>
        <Step title="Send the request">
          <p>Give <code>request.csr</code> to the authority. Keep <code>request.key</code>, and never send it.</p>
        </Step>
        <Step title="Use the certificate that comes back">
          <p>
            {docker ? "Mount the folder that holds the files, set these variables, then replace the container. " : "Name the files in these variables, then restart NerdGram. "}
            <DocsLink href={docker ? "/docs/docs/https.md#docker" : "/docs/docs/https.md#set-it-up-with-files"}>{docker ? "HTTPS in Docker" : "Set it up with files"}</DocsLink>
          </p>
          <div className="https-map">
            <FileTo name="Certificate" target="NERDGRAM_TLS_CERT" />
            <FileTo name="request.key" target="NERDGRAM_TLS_KEY" />
            <FileTo name="CA chain" target="NERDGRAM_TLS_CA" />
          </div>
        </Step>
      </ol>
    </>
  );
}

/** Your own CA and a certificate it signed, or a key and a signing request made in a terminal. */
export type GuideTopic = "ca" | "request";

type HttpsGuideProps = {
  topic: GuideTopic;
  docker: boolean;
  /** The NERDGRAM_TLS_ variables name the files, so Settings takes no upload. */
  byVariables: boolean;
  onClose: () => void;
};

export function HttpsGuide({ topic, docker, byVariables, onClose }: HttpsGuideProps) {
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

  const passwordFile = windows ? <> Put the password in a file of its own, and name it in <code>NERDGRAM_TLS_PASSPHRASE_FILE</code>.</> : null;
  const nameFields = (
    <>
      <label htmlFor={`${ids}-names`}>Names and addresses, separated by commas</label>
      <input
        id={`${ids}-names`}
        type="text"
        // The other guide starts on its tabs.
        autoFocus={topic === "request"}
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
          : topic === "request"
            ? "Public authorities refuse localhost, private addresses, and internal names. Nothing is added for you."
            : "Leave it empty for this machine only. localhost is always included."}
      </p>
      <label htmlFor={`${ids}-bits`}>Key size</label>
      <select id={`${ids}-bits`} value={bits} aria-describedby={`${ids}-bits-help`} onChange={(event) => setBits(KEY_SIZES.find((size) => String(size) === event.target.value) ?? DEFAULT_KEY_SIZE)}>
        {KEY_SIZES.map((size) => <option key={size} value={size}>RSA {size} bits</option>)}
      </select>
      <p id={`${ids}-bits-help`} className="https-help">
        {bits === 8192 ? "Making keys this large can take a few minutes, and each connection starts a little slower." : "Larger keys are stronger, and every size here works in current browsers."}
      </p>
    </>
  );

  // A portal, because a click inside a settings card also moves the page to that card.
  return createPortal(
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal https-guide" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`} onClick={(event) => event.stopPropagation()}>
        <DialogHeader title={topic === "request" ? "Make a signing request" : "Make your own CA and certificate"} titleId={`${ids}-title`} onClose={onClose} />
        <div className="modal-scroll">
          {topic === "request" ? (
            <RequestSteps docker={docker} command={requestCommand(wanted, bits)}>{nameFields}</RequestSteps>
          ) : (
            <>
            <p>
              A certificate authority (CA) of your own signs the certificate. A device that trusts the CA shows no warning. Nothing has to be
              installed on macOS or Windows.
            </p>
            <Overview windows={windows} byVariables={byVariables} />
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
                  {nameFields}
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
                <Step title={docker ? "Give the files to the container" : byVariables ? "Name the files in the variables" : "Add them in Settings"}>
                  {docker ? (
                    <p>Mount the folder, set the variables, then replace the container. Stop and start is not enough. <strong>HTTPS for NerdGram</strong> has the commands.{passwordFile} <DocsLink href="/docs/docs/https.md#docker">HTTPS in Docker</DocsLink></p>
                  ) : byVariables ? (
                    <p>Replace the files that the variables name now, and NerdGram uses them within a minute. After changing a variable, restart NerdGram.{passwordFile} <DocsLink href="/docs/docs/https.md#set-it-up-with-files">Set it up with files</DocsLink></p>
                  ) : (
                    <p>Close this guide. Under <strong>No browser warnings</strong>, pick <strong>{windows ? "One PFX file with both" : "A certificate and a private key"}</strong> and add the files.{windows ? " Then type the password you chose." : ""} HTTPS starts at once, without a restart.</p>
                  )}
                  <div className="https-map">
                    {windows ? (
                      <FileTo name="server.pfx" target={byVariables ? "NERDGRAM_TLS_PFX" : "PFX file"} />
                    ) : (
                      <>
                        <FileTo name="server.crt" target={byVariables ? "NERDGRAM_TLS_CERT" : "Identity certificate"} />
                        <FileTo name="server.key" target={byVariables ? "NERDGRAM_TLS_KEY" : "Private key"} />
                      </>
                    )}
                    <FileTo name={windows ? "ca.cer" : "ca.crt"} target={byVariables ? "NERDGRAM_TLS_CA" : "CA certificate"} />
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
                This certificate lasts two years. To renew it, run step 2 again and {byVariables ? "replace the files" : "add the new files"}. It reuses the same CA, so devices keep trusting it.
              </p>
            </div>
            </>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
