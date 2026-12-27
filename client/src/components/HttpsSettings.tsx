import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api } from "../api";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { confirmChoice } from "../lib/confirmChoice";
import { formatDateTime } from "../lib/formatTime";
import { certificateCovers, fileToBase64, switchedAddress } from "../lib/httpsSwitch";
import type { CertificateUpload, HttpsCertificate, HttpsStatus } from "../types";
import { CertificateFile } from "./CertificateFile";
import { DocsLink } from "./DocsLink";
import { HttpsGuide } from "./HttpsGuide";
import { SettingsCard } from "./SettingsCard";

const DOCS = "/docs/docs/https.md";
const CERTIFICATE_FILES = ".pem,.crt,.cer,.der,.p7b,.p7c,.txt";
const MAX_FILE_BYTES = 256 * 1024;

type Kind = "files" | "pfx";
type Field = "certificate" | "key" | "ca" | "pfx";

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "The HTTPS request failed.";
}

function statusCopy(status: HttpsStatus, when: (iso: string) => string): { state: string; label: string; detail: string } {
  const certificate = status.certificate;
  if (!status.active || !certificate) return { state: "setup", label: "Off", detail: "NerdGram uses plain HTTP." };
  if (certificate.expired) return { state: "attention", label: "Certificate expired", detail: `It ended ${when(certificate.validTo)}. Browsers show a warning until you replace it.` };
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

function NamesToAllow({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="https-note" role="note">
      NerdGram does not answer to {names.join(", ")} yet. To use {names.length === 1 ? "it" : "them"}, add{" "}
      {names.length === 1 ? "it" : "each"} to <code>NERDGRAM_ALLOWED_HOSTS</code> and its <code>https://</code> address to{" "}
      <code>NERDGRAM_CORS_ORIGINS</code>, then start NerdGram again.
    </div>
  );
}

export function HttpsSettings({ goTo = (href: string) => window.location.assign(href) }: { goTo?: (href: string) => void }) {
  const ids = useId();
  const format = useDateTimeFormat();
  const when = useCallback((iso: string) => formatDateTime(iso, { format }), [format]);
  const [status, setStatus] = useState<HttpsStatus | null>(null);
  const [kind, setKind] = useState<Kind>("files");
  const [files, setFiles] = useState<Partial<Record<Field, File>>>({});
  const [password, setPassword] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const guideButton = useRef<HTMLButtonElement>(null);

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
    }
  };

  const choose = (field: Field, file: File | null) => {
    setNotice(null);
    if (file && file.size > MAX_FILE_BYTES) {
      setError(`${file.name} is too large to be a certificate or key.`);
      return;
    }
    setError(null);
    setFiles((current) => ({ ...current, [field]: file ?? undefined }));
  };

  const closeGuide = useCallback(() => {
    setGuide(false);
    guideButton.current?.focus();
  }, []);

  const active = status?.active === true;
  const canChange = status !== null && status.local && !status.docker && !status.disabled && status.source !== "environment";
  const showForm = canChange && (!active || replacing);
  const ready = kind === "pfx" ? Boolean(files.pfx) : Boolean(files.certificate && files.key && files.ca);
  const copy = status ? statusCopy(status, when) : null;

  const turnOn = () =>
    run(async () => {
      const upload: CertificateUpload = {};
      const fields: Field[] = kind === "pfx" ? ["pfx", "ca"] : ["certificate", "key", "ca"];
      for (const field of fields) {
        const file = files[field];
        if (file) upload[field] = await fileToBase64(file);
      }
      if (password) upload.passphrase = password;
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
            <NamesToAllow names={checked.needsAllowing} />
            {active ? null : (
              <ul className="https-points">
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
      setReplacing(false);
      setStatus(next);
      if (active) setNotice("NerdGram is using the new certificate.");
      else goTo(switchedAddress(window.location.href, true));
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

  return (
    <SettingsCard
      id="https"
      title="HTTPS"
      summary={active && copy ? copy.label : "Encrypt the web UI, the API, and MCP with your certificate."}
      badge={status?.certificate?.expired ? "Expired" : status?.certificate?.expiresSoon ? "Expires soon" : null}
    >
      <p>
        HTTPS is optional. Without a certificate, NerdGram uses plain HTTP. With one, everything uses HTTPS only.{" "}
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
      {status?.certificate ? <CertificateDetails certificate={status.certificate} when={when} /> : null}
      {status ? <NamesToAllow names={status.needsAllowing} /> : null}

      {status?.disabled === "environment" ? <p><code>NERDGRAM_HTTPS=off</code> keeps HTTPS off. Remove it and start NerdGram again to use a certificate.</p> : null}
      {status?.disabled === "development" ? <p>The development server does not use HTTPS.</p> : null}
      {status?.source === "environment" ? <p>The <code>NERDGRAM_TLS_</code> variables name the certificate files. Replace the files in place to renew, and NerdGram uses them within a minute.</p> : null}
      {status && !status.disabled && status.source !== "environment" ? (
        status.docker ? (
          <ol className="sync-steps" data-testid="https-docker-steps">
            <li>On the host, put the files in a folder that uid 1001 can read, such as <code>/srv/nerdgram-certs</code>.</li>
            <li>Mount it: <code>-v /srv/nerdgram-certs:/certs:ro</code></li>
            <li>Name each file, such as <code>-e NERDGRAM_TLS_CERT=/certs/server.crt</code>, with <code>NERDGRAM_TLS_KEY</code> and <code>NERDGRAM_TLS_CA</code>.</li>
            <li>Recreate the container. <DocsLink href={`${DOCS}#docker`}>Example for Compose</DocsLink></li>
          </ol>
        ) : !status.local ? (
          <p>Certificates can only be changed on the NerdGram machine, at <code>localhost</code> or <code>127.0.0.1</code>.</p>
        ) : null
      ) : null}

      {showForm ? (
        <>
          <fieldset className="https-kind">
            <legend>What do you have?</legend>
            <label className="sync-check">
              <input type="radio" name={`${ids}-kind`} checked={kind === "files"} disabled={busy} onChange={() => setKind("files")} />
              <span>A certificate and a private key</span>
            </label>
            <label className="sync-check">
              <input type="radio" name={`${ids}-kind`} checked={kind === "pfx"} disabled={busy} onChange={() => setKind("pfx")} />
              <span>One PFX file with both</span>
            </label>
          </fieldset>
          <div className="https-files">
            {kind === "pfx" ? (
              <CertificateFile label="PFX file" hint="PFX or P12" accept=".pfx,.p12,.pkcs12" file={files.pfx ?? null} disabled={busy} onChoose={(file) => choose("pfx", file)} />
            ) : (
              <>
                <CertificateFile label="Identity certificate" hint="For this machine. PEM, CRT, CER, DER, or P7B" accept={CERTIFICATE_FILES} file={files.certificate ?? null} disabled={busy} onChoose={(file) => choose("certificate", file)} />
                <CertificateFile label="Private key" hint="Belongs to that certificate. PEM, KEY, or DER" accept=".pem,.key,.der,.pk8,.p8,.txt" file={files.key ?? null} disabled={busy} onChoose={(file) => choose("key", file)} />
              </>
            )}
            <CertificateFile
              label="CA certificate"
              hint={kind === "pfx" ? "Signed the certificate. Optional when the PFX holds it" : "Signed the certificate. With intermediates, if any"}
              accept={CERTIFICATE_FILES}
              file={files.ca ?? null}
              disabled={busy}
              onChoose={(file) => choose("ca", file)}
            />
          </div>
          <label htmlFor={`${ids}-password`}>{kind === "pfx" ? "PFX password" : "Private key password, if it has one"}</label>
          <input id={`${ids}-password`} type="password" autoComplete="off" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} />
        </>
      ) : null}

      <div className="modal-actions https-actions">
        {status && !status.disabled ? (
          <button ref={guideButton} type="button" className="btn btn-ghost https-guide-button" onClick={() => setGuide(true)}>
            How to get a certificate
          </button>
        ) : null}
        {canChange && active && !replacing ? (
          <>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void turnOff()}>Turn off HTTPS</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setReplacing(true)}>Replace certificate</button>
          </>
        ) : null}
        {showForm ? (
          <>
            {active ? <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setReplacing(false)}>Cancel</button> : null}
            <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={() => void turnOn()}>
              {active ? "Check and use" : "Check and turn on"}
            </button>
          </>
        ) : null}
      </div>
      {guide ? <HttpsGuide docker={status?.docker === true} onClose={closeGuide} /> : null}
    </SettingsCard>
  );
}
