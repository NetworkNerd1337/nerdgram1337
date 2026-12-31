import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { confirmChoice } from "../lib/confirmChoice";
import { formatDateTime } from "../lib/formatTime";
import { DEFAULT_KEY_SIZE, isAddress, KEY_SIZES, LOCAL_NAMES, parseGuideNames } from "../lib/httpsGuide";
import { detectPlatform } from "../lib/shortcut";
import { certificateCovers, fileToBase64, switchedAddress } from "../lib/httpsSwitch";
import type { CertificateUpload, HttpsCertificate, HttpsStatus } from "../types";
import { DockerBrowserAccess } from "./DockerBrowserAccess";
import { DocsLink } from "./DocsLink";
import { DockerManage, DockerQuick, DockerSteps, HttpsChoice, UploadForm, type HttpsWay, type UploadField, type UploadFormat } from "./HttpsChoices";
import { HttpsGuide, type GuideTopic } from "./HttpsGuide";
import { EMPTY_DRAFT, readDraft, RequestForm, WaitingRequest, type RequestDraft } from "./HttpsRequest";
import { RestartHelp } from "./RestartHelp";
import { SettingsCard } from "./SettingsCard";

const DOCS = "/docs/docs/https.md";
const MAX_FILE_BYTES = 256 * 1024;

function onWindows(): boolean {
  return detectPlatform(navigator.userAgent, navigator.maxTouchPoints).system === "windows";
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "The HTTPS request failed.";
}

/** Automatic renewal is on and nothing is in its way. */
function renewsItself(status: HttpsStatus): boolean {
  return status.generated?.autoRenew === true && !status.autoRenewProblem && !status.renewalProblem && !status.certificate?.expired;
}

function statusCopy(status: HttpsStatus, when: (iso: string) => string): { state: string; label: string; detail: string } {
  const certificate = status.certificate;
  if (!status.active || !certificate) return { state: "setup", label: "Off", detail: "NerdGram uses plain HTTP." };
  if (certificate.expired) return { state: "attention", label: "Certificate expired", detail: `It ended ${when(certificate.validTo)}. Browsers show a warning until you replace it.` };
  if (renewsItself(status)) {
    const renewal = Date.parse(status.generated!.renewsAt) <= Date.now() ? "NerdGram is about to renew it." : `NerdGram renews it on ${when(status.generated!.renewsAt)}.`;
    return { state: "connected", label: "HTTPS only", detail: `The certificate is valid until ${when(certificate.validTo)}. ${renewal}` };
  }
  if (certificate.expiresSoon) {
    const days = certificate.daysLeft;
    return { state: "warning", label: days === 0 ? "Expires today" : `Expires in ${days} ${days === 1 ? "day" : "days"}`, detail: `Replace it before ${when(certificate.validTo)}.` };
  }
  return { state: "connected", label: "HTTPS only", detail: `The certificate is valid until ${when(certificate.validTo)}.` };
}

function CertificateDetails({ certificate, when }: { certificate: HttpsCertificate; when: (iso: string) => string }) {
  return (
    <>
      <dl className="https-details">
        <div><dt>Issued to</dt><dd>{certificate.subject}</dd></div>
        <div><dt>Issued by</dt><dd>{certificate.selfSigned ? "Itself (self-signed)" : certificate.issuer}</dd></div>
        <div><dt>Works for</dt><dd>{certificate.names.join(", ")}</dd></div>
        <div><dt>Valid until</dt><dd>{when(certificate.validTo)}</dd></div>
      </dl>
      {certificate.caution ? <div className="https-note" role="note">{certificate.caution}</div> : null}
    </>
  );
}

function AutoRenew({ id, checked, disabled, onChange }: { id: string; checked: boolean; disabled: boolean; onChange: (enabled: boolean) => void }) {
  return (
    <div className="https-auto-renew">
      <label className="sync-check">
        <input type="checkbox" checked={checked} disabled={disabled} aria-describedby={id} onChange={(event) => onChange(event.target.checked)} />
        <span>Renew automatically</span>
      </label>
      <p id={id} className="https-help">
        NerdGram makes the next certificate 10 days before this one ends, with the same names and key size. Each browser then warns once more, and scripts and devices that trust the old certificate file need the new one.
      </p>
    </div>
  );
}

function NamesToAllow({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="https-note" role="note">
      NerdGram does not answer to {names.join(", ")} yet. To use {names.length === 1 ? "it" : "them"}, add{" "}
      {names.length === 1 ? "it" : "each"} to <code>NERDGRAM_ALLOWED_HOSTS</code> and its <code>https://</code> address to{" "}
      <code>NERDGRAM_CORS_ORIGINS</code>, then follow <strong>How to restart NerdGram</strong> under <strong>HTTPS for NerdGram</strong>.
    </div>
  );
}

/** The certificate is ready for an address that NerdGram does not listen on yet. Moving there is the next step. */
function AddressNext({ addresses, docker = false, inDialog = false }: { addresses: readonly string[]; docker?: boolean; inDialog?: boolean }) {
  if (addresses.length === 0) return null;
  return (
    <div className="https-note" role="note" data-testid="https-address-next">
      The certificate also covers {addresses.join(", ")}, but NerdGram does not answer there yet. To use {addresses.length === 1 ? "it" : "one of them"}, open{" "}
      {inDialog ? <strong>Address and port</strong> : <Link to="#host">Address and port</Link>} {inDialog ? "in Settings afterward" : "next"}. HTTPS stays on after the move.
      {docker ? " From then on, this certificate is managed in a terminal, so choose Renew automatically first if you want it." : ""}
    </div>
  );
}

/** The same page has to load again after a renewal, because the browser has not accepted the new certificate yet. */
function openAddress(href: string): void {
  const samePage = href.split("#")[0] === window.location.href.split("#")[0];
  window.location.assign(href);
  if (samePage) window.location.reload();
}

/** `localhost` and the loopback addresses are always in the certificate, so the box does not list them. */
function otherNames(names: readonly string[]): string {
  return names.filter((name) => !LOCAL_NAMES.includes(name)).join(", ");
}

/** The names of the certificate in use, or the names that already work. A public authority refuses the rest. */
function requestNames(status: HttpsStatus | null): string {
  if (!status?.certificate) return (status?.suggestedNames ?? []).filter((name) => !isAddress(name)).join(", ");
  return status.generated ? otherNames(status.certificate.names) : status.certificate.names.join(", ");
}

export function HttpsSettings({ goTo = openAddress }: { goTo?: (href: string) => void }) {
  const ids = useId();
  const format = useDateTimeFormat();
  const when = useCallback((iso: string) => formatDateTime(iso, { format }), [format]);
  const [status, setStatus] = useState<HttpsStatus | null>(null);
  const [way, setWay] = useState<HttpsWay | null>(null);
  const [chosenFormat, setChosenFormat] = useState<UploadFormat | null>(null);
  const [files, setFiles] = useState<Partial<Record<UploadField, File>>>({});
  const [password, setPassword] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState<string | null>(null);
  const [draft, setDraft] = useState<RequestDraft | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [chosenSize, setChosenSize] = useState<number | null>(null);
  const [chosenRenew, setChosenRenew] = useState<boolean | null>(null);
  const [guide, setGuide] = useState<GuideTopic | null>(null);
  const guideOpener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.https().then(
      (next) => {
        if (!cancelled) setStatus(next);
      },
      (err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
      setMaking(null);
    }
  };

  const smallEnough = (file: File | null) => {
    setNotice(null);
    const fits = !file || file.size <= MAX_FILE_BYTES;
    setError(fits ? null : `${file.name} is too large to be a certificate or key.`);
    return fits;
  };

  const choose = (field: UploadField, file: File | null) => {
    if (!smallEnough(file)) return;
    setFiles((current) => ({ ...current, [field]: file ?? undefined }));
  };

  const closeGuide = useCallback(() => {
    setGuide(null);
    guideOpener.current?.focus();
  }, []);

  const active = status?.active === true;
  const canChange = status !== null && status.local && !status.disabled && status.source !== "environment";
  const request = status?.request ?? null;
  const showForm = canChange && (replacing || (!active && !request));
  // A browser that may not change a container gets the same choices, with the steps to follow on the host.
  const dockerByHand = status?.docker === true && !status.local && !status.disabled && status.source !== "environment";
  const showDocker = dockerByHand && !active;
  // The guide makes one PFX file on Windows, and separate files elsewhere.
  const uploadFormat: UploadFormat = chosenFormat ?? (way === "ca" && onWindows() ? "pfx" : "files");
  const generated = active ? status.generated : null;
  const namesText = typed ?? otherNames(generated && status?.certificate ? status.certificate.names : (status?.suggestedNames ?? []));
  const { names, invalid } = parseGuideNames(namesText);
  const keySize = chosenSize ?? generated?.keySize ?? DEFAULT_KEY_SIZE;
  const autoRenew = chosenRenew ?? generated?.autoRenew ?? false;
  const wantedDraft: RequestDraft = draft ?? { ...EMPTY_DRAFT, names: requestNames(status) };
  const { details } = readDraft(wantedDraft);
  const ready = way === "authority" ? details !== null : way === "quick" ? invalid.length === 0 : uploadFormat === "pfx" ? Boolean(files.pfx) : Boolean(files.certificate && files.key && files.ca);
  const copy = status ? statusCopy(status, when) : null;

  const closeForm = () => {
    setReplacing(false);
    setWay(null);
    setChosenFormat(null);
  };

  const openForm = () => {
    setWay(generated ? "quick" : null);
    setChosenRenew(null);
    setReplacing(true);
  };

  const uploadChosen = () =>
    run(async () => {
      const upload: CertificateUpload = {};
      const fields: UploadField[] = uploadFormat === "pfx" ? ["pfx", "ca"] : ["certificate", "key", "ca"];
      for (const field of fields) {
        const file = files[field];
        if (file) upload[field] = await fileToBase64(file);
      }
      // The guide makes a key without a password, so that form has no box for one.
      if (password && !(way === "ca" && uploadFormat === "files")) upload.passphrase = password;
      await turnOn(upload);
    });

  const installSigned = (certificate: File, ca: File | null) =>
    run(async () => {
      const upload: CertificateUpload = { request: true, certificate: await fileToBase64(certificate) };
      if (ca) upload.ca = await fileToBase64(ca);
      await turnOn(upload);
    });

  const turnOn = async (upload: CertificateUpload) => {
    const checked = await api.checkCertificate(upload);
    const covered = certificateCovers(checked.certificate.names, window.location.hostname);
    const confirmed = await confirmChoice({
      title: active ? "Use this certificate?" : "Turn on HTTPS?",
      confirmLabel: active ? "Use certificate" : "Turn on HTTPS",
      message: (
        <>
          <CertificateDetails certificate={checked.certificate} when={when} />
          {covered ? null : (
            <div className="https-note" role="note">
              The certificate does not list <code>{window.location.hostname}</code>, the address you are using now. The browser will warn about it here.
            </div>
          )}
          {checked.missingNames?.length ? (
            <div className="https-note" role="note">You asked for {checked.missingNames.join(", ")}, and the certificate does not list {checked.missingNames.length === 1 ? "it" : "them"}.</div>
          ) : null}
          {checked.chainMissing ? (
            <div className="https-note" role="note">No CA certificate came with it. If your authority also sent a chain or intermediate file, cancel and add it, or some browsers and tools will refuse the connection.</div>
          ) : null}
          <NamesToAllow names={checked.needsAllowing} />
          <AddressNext addresses={checked.needsAddress} inDialog />
          {active ? null : (
            <ul className="https-points">
              <li>It takes effect at once. NerdGram does not restart.</li>
              <li>The web UI, the API, and MCP stop accepting <code>http://</code> right away.</li>
              <li>Save your work in other NerdGram tabs first. They have to be opened again.</li>
              <li>This page moves to <code>https://</code>. The browser treats that as a new site, so Appearance and other choices it remembers start fresh.</li>
            </ul>
          )}
        </>
      ),
    });
    if (!confirmed) return;
    const next = await api.saveCertificate(upload);
    setFiles({});
    setPassword("");
    closeForm();
    setStatus(next);
    if (active && !next.certificate?.selfSigned) setNotice("NerdGram is using the new certificate.");
    else goTo(switchedAddress(window.location.href, true));
  };

  const createRequest = () =>
    run(async () => {
      if (!details) return;
      setMaking("Making the private key and the signing request. Keep this page open.");
      setStatus(await api.createSigningRequest(details));
      setDraft(null);
      closeForm();
      setNotice("The signing request is ready. Download it and send it to your authority.");
    });

  const deleteRequest = () =>
    run(async () => {
      if (!request) return;
      const confirmed = await confirmChoice({
        title: "Delete the signing request?",
        message: "NerdGram deletes the request and its private key for good. A certificate made from this request can then never be installed, even if your authority has already issued it.",
        confirmLabel: "Delete request",
        danger: true,
      });
      if (!confirmed) return;
      setStatus(await api.deleteSigningRequest(request.id));
      setNotice("The signing request and its private key are deleted.");
    });

  /** With `renew`, the same names and key size as the certificate in use. */
  const generate = (renew: boolean) =>
    run(async () => {
      const wanted = renew && status?.certificate ? status.certificate.names : names;
      const size = renew && generated ? generated.keySize : keySize;
      const automatic = renew && generated ? generated.autoRenew : autoRenew;
      const confirmed = await confirmChoice({
        title: renew ? "Renew the certificate?" : active ? "Make a new certificate?" : "Make a certificate and turn on HTTPS?",
        confirmLabel: renew ? "Renew certificate" : active ? "Make certificate" : "Turn on HTTPS",
        message: (
          <>
            <dl className="https-details">
              <div><dt>Issued by</dt><dd>Itself (self-signed)</dd></div>
              <div><dt>Works for</dt><dd>{wanted.join(", ")}</dd></div>
              <div><dt>Key</dt><dd>RSA {size} bits</dd></div>
              <div><dt>Lasts</dt><dd>Two years</dd></div>
              <div><dt>Renewal</dt><dd>{automatic ? "Automatic, 10 days before it ends" : "By hand. The dashboard warns from 60 days before it ends"}</dd></div>
            </dl>
            <ul className="https-points">
              <li>It takes effect at once. NerdGram does not restart.</li>
              <li>Every browser {active ? "warns again, because this is a new certificate" : "warns the first time, because no authority signed it"}. Choose the advanced option, then continue.</li>
              <li>Scripts and MCP clients on other machines cannot accept a warning. Give them the certificate file from this card.</li>
              <li>Save your work in other NerdGram tabs first. {active ? "They cannot save until the browser accepts the new certificate." : "They have to be opened again."}</li>
              {active ? null : <li>The web UI, the API, and MCP stop accepting <code>http://</code> right away.</li>}
            </ul>
          </>
        ),
      });
      if (!confirmed) return;
      setMaking("Making the certificate. Keep this page open.");
      await api.generateCertificate(wanted.filter((name) => !LOCAL_NAMES.includes(name)), size, automatic);
      goTo(switchedAddress(window.location.href, true));
    });

  const changeAutoRenew = (enabled: boolean) =>
    run(async () => {
      setStatus(await api.setAutoRenew(enabled));
      setNotice(enabled ? "Automatic renewal is on." : "Automatic renewal is off. The dashboard warns from 60 days before the certificate ends.");
    });

  const turnOff = () =>
    run(async () => {
      const confirmed = await confirmChoice({
        title: "Turn off HTTPS?",
        message: "NerdGram deletes its copy of the certificate and private key, and uses plain HTTP again. Anyone on the network path can then read the traffic. Save your work in other NerdGram tabs first.",
        confirmLabel: "Turn off HTTPS",
        danger: true,
      });
      if (!confirmed) return;
      setStatus(await api.removeCertificate());
      goTo(switchedAddress(window.location.href, false));
    });

  const guideButton = (topic: GuideTopic, label: string) => (
    <button
      type="button"
      className="btn btn-ghost https-guide-button"
      onClick={(event) => {
        guideOpener.current = event.currentTarget;
        setGuide(topic);
      }}
    >
      {label}
    </button>
  );

  const uploadForm = (fromGuide: boolean) => (
    <UploadForm fromGuide={fromGuide} format={uploadFormat} files={files} password={password} disabled={busy} onFormat={setChosenFormat} onChoose={choose} onPassword={setPassword} />
  );

  const submit = (
    <>
      {making ? <div className="status-banner" role="status">{making}</div> : null}
      <div className="modal-actions https-actions">
        <p className="https-help">{way === "authority" ? "Nothing else changes until the signed certificate is installed." : "Takes effect at once, no restart needed."}</p>
        <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={() => void (way === "authority" ? createRequest() : way === "quick" ? generate(false) : uploadChosen())}>
          {way === "authority" ? "Create signing request" : way === "quick" ? (active ? "Make certificate" : "Make and turn on") : active ? "Check and use" : "Check and turn on"}
        </button>
      </div>
    </>
  );

  return (
    <SettingsCard
      id="https"
      title="HTTPS for NerdGram"
      summary={active && copy ? copy.label : "Encrypt the web UI, the API, and MCP with your certificate."}
      badge={status?.certificate?.expired ? "Expired" : status?.certificate?.expiresSoon && !renewsItself(status) ? "Expires soon" : null}
    >
      <p>
        {active ? "The web UI, the API, and MCP use this certificate." : "HTTPS is optional. Without a certificate, NerdGram uses plain HTTP. With one, everything uses HTTPS only."}{" "}
        <DocsLink href={DOCS}>About HTTPS</DocsLink>
      </p>
      {copy ? (
        <p className="sync-status" data-state={copy.state} data-testid="https-status">
          <span className="sync-status-label">{copy.label}</span>
          <span>{copy.detail}</span>
        </p>
      ) : null}
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <div className="status-banner" role="status">{notice}</div> : null}
      {status?.renewalProblem ? (
        <div className="error-banner" role="alert">The renewed certificate was not used. {status.renewalProblem} The earlier one still works.</div>
      ) : null}
      {status?.autoRenewProblem ? (
        <div className="error-banner" role="alert">Automatic renewal did not work. {status.autoRenewProblem} NerdGram tries again every hour. You can also select Renew certificate.</div>
      ) : null}
      {status?.certificate ? <CertificateDetails certificate={status.certificate} when={when} /> : null}
      {generated ? (
        <p>
          <a href="/api/https/certificate" download="nerdgram.crt">Download the certificate</a> for a device or script that should trust it. It does not hold the key.
        </p>
      ) : null}
      {generated && canChange && !replacing ? <AutoRenew id={`${ids}-renew-help`} checked={generated.autoRenew} disabled={busy} onChange={(enabled) => void changeAutoRenew(enabled)} /> : null}
      {status ? <NamesToAllow names={status.needsAllowing} /> : null}
      {status ? <AddressNext addresses={status.needsAddress} docker={status.docker && status.local && generated?.autoRenew === false} /> : null}

      {request && status ? (
        <WaitingRequest
          key={request.id}
          request={request}
          local={status.local}
          canInstall={canChange}
          active={active}
          busy={busy}
          when={when}
          onChoose={smallEnough}
          onInstall={(certificate, ca) => void installSigned(certificate, ca)}
          onDelete={() => void deleteRequest()}
        />
      ) : null}

      {status?.disabled === "environment" ? <p><code>NERDGRAM_HTTPS=off</code> keeps HTTPS off. Remove it and restart NerdGram to use a certificate.</p> : null}
      {status?.disabled === "development" ? <p>The development server does not use HTTPS.</p> : null}
      {status?.source === "environment" ? <p>The <code>NERDGRAM_TLS_</code> variables name the certificate files. Replace the files in place to renew, and NerdGram uses them within a minute.</p> : null}
      {status && !status.disabled && status.source !== "environment" && !status.docker && !status.local ? (
        <p>Certificates can only be changed on the NerdGram machine. Open NerdGram there by its IP address, such as <code>127.0.0.1</code>, not by a name.</p>
      ) : null}
      {status && !status.disabled && !status.docker && !generated && !canChange ? (
        <div className="modal-actions https-actions is-start">{guideButton("ca", "How to make your own CA")}{status.source === "environment" ? guideButton("request", "How to make a signing request") : null}</div>
      ) : null}

      {dockerByHand && active ? <DockerManage generated={generated} /> : null}

      {showForm || showDocker ? (
        <fieldset className="https-choices">
          <legend>{active ? "What do you want to use instead?" : "How do you want to set up HTTPS?"}</legend>
          <HttpsChoice
            group={`${ids}-way`}
            title="Quick setup"
            hint={showDocker ? "One command on the Docker host makes the certificate. Each browser warns the first time, and you accept it." : "NerdGram makes the certificate. Each browser warns the first time, and you accept it."}
            checked={way === "quick"}
            disabled={busy}
            onChoose={() => setWay("quick")}
          >
            {showDocker ? <DockerQuick /> : <><div className="https-generate">
              <label htmlFor={`${ids}-names`}>Names and addresses people use to open NerdGram, separated by commas</label>
              <input
                id={`${ids}-names`}
                type="text"
                value={namesText}
                placeholder="nerdgram.example, 192.168.1.10"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy}
                aria-invalid={invalid.length > 0}
                aria-describedby={`${ids}-names-help`}
                onChange={(event) => setTyped(event.target.value)}
              />
              <p id={`${ids}-names-help`} className={invalid.length > 0 ? "update-error" : "https-help"} role={invalid.length > 0 ? "alert" : undefined}>
                {invalid.length > 0 ? `Not a name or address: ${invalid.join(", ")}` : "Leave it empty for this machine only. localhost is always included."}
              </p>
              <label htmlFor={`${ids}-size`}>Key size</label>
              <select id={`${ids}-size`} value={keySize} disabled={busy} aria-describedby={`${ids}-size-help`} onChange={(event) => setChosenSize(Number(event.target.value))}>
                {KEY_SIZES.map((size) => <option key={size} value={size}>RSA {size} bits</option>)}
              </select>
              <p id={`${ids}-size-help`} className="https-help">{keySize === 8192 ? "Making a key this large can take a minute or more." : "Larger keys are stronger, and every size here works in current browsers."}</p>
              <AutoRenew id={`${ids}-make-renew-help`} checked={autoRenew} disabled={busy} onChange={setChosenRenew} />
            </div>
            {submit}</>}
          </HttpsChoice>
          <HttpsChoice
            group={`${ids}-way`}
            title="No browser warnings"
            hint="Make your own certificate authority (CA). You trust it once on each device."
            checked={way === "ca"}
            disabled={busy}
            onChoose={() => setWay("ca")}
          >
            {showDocker ? <DockerSteps way="ca" guideButton={guideButton("ca", "Open the guide")} /> : (
              <>
                <h4>1. Make the CA and the certificate</h4>
                <p>The guide has one command to copy. It ends with how to trust the CA on each device.</p>
                <div className="modal-actions https-actions is-start">{guideButton("ca", "Open the guide")}</div>
                <h4>2. Add the files it made</h4>
                {uploadForm(true)}
                {submit}
              </>
            )}
          </HttpsChoice>
          <HttpsChoice
            group={`${ids}-way`}
            title="I already have a certificate"
            hint={showDocker ? "Mount the files in the container." : "Add the certificate, its private key, and the CA certificate, or one PFX file."}
            checked={way === "own"}
            disabled={busy}
            onChoose={() => setWay("own")}
          >
            {showDocker ? <DockerSteps way="own" guideButton={null} /> : <>{uploadForm(false)}{submit}</>}
          </HttpsChoice>
          {request ? null : (
            <HttpsChoice
              group={`${ids}-way`}
              title="Have an authority sign one"
              hint="Create a signing request (CSR) for a public authority or your company's CA."
              checked={way === "authority"}
              disabled={busy}
              onChoose={() => setWay("authority")}
            >
              {showDocker ? <DockerSteps way="authority" guideButton={guideButton("request", "Open the guide")} /> : status?.canRequest ? (
                <>
                  <RequestForm draft={wantedDraft} disabled={busy} onChange={setDraft} />
                  {submit}
                </>
              ) : (
                <>
                  <p>NerdGram cannot keep a private key here, because its settings are inside the diagram folder. Make the key and the request in a terminal instead.</p>
                  <div className="modal-actions https-actions is-start">{guideButton("request", "Open the guide")}</div>
                </>
              )}
            </HttpsChoice>
          )}
        </fieldset>
      ) : null}
      {showDocker ? <DockerBrowserAccess action="manage HTTPS" /> : null}

      {making && !showForm ? <div className="status-banner" role="status">{making}</div> : null}
      {canChange && (active || request) ? (
        <div className="modal-actions https-actions">
          {!active && !replacing ? (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={openForm}>Use another certificate</button>
          ) : null}
          {active && !replacing ? (
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void turnOff()}>Turn off HTTPS</button>
              <button type="button" className={generated ? "btn btn-ghost" : "btn btn-primary"} disabled={busy} onClick={openForm}>Replace certificate</button>
              {generated ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void generate(true)}>Renew certificate</button> : null}
            </>
          ) : null}
          {replacing ? <button type="button" className="btn btn-ghost" disabled={busy} onClick={closeForm}>Cancel</button> : null}
        </div>
      ) : null}
      {status ? <RestartHelp status={status} /> : null}
      {guide ? <HttpsGuide topic={guide} docker={status?.docker === true && !canChange} byVariables={(status?.docker === true && !canChange) || status?.source === "environment"} onClose={closeGuide} /> : null}
    </SettingsCard>
  );
}
