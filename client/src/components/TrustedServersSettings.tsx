import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { confirmChoice } from "../lib/confirmChoice";
import { formatDateTime } from "../lib/formatTime";
import { fileToBase64 } from "../lib/httpsSwitch";
import type { TrustedCertificate, TrustedStatus } from "../types";
import { CertificateFile } from "./CertificateFile";
import { CommandBlock } from "./CommandBlock";
import { DockerBrowserAccess } from "./DockerBrowserAccess";
import { DocsLink } from "./DocsLink";
import { SettingsCard } from "./SettingsCard";

const DOCS = "/docs/docs/https.md#trust-another-server";
const MAX_FILE_BYTES = 256 * 1024;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "The request failed.";
}

function countText(count: number): string {
  return `${count} ${count === 1 ? "certificate" : "certificates"} added`;
}

function issuerText(item: TrustedCertificate): string {
  return item.issuer === item.subject ? "Itself" : item.issuer;
}

/** Lines break only after a colon, so pairs stay whole when people compare them. */
function Fingerprint({ value }: { value: string }) {
  return value.split(":").map((pair, index, all) => (
    <Fragment key={index}>{pair}{index < all.length - 1 ? <>:<wbr /></> : null}</Fragment>
  ));
}

/** What a file holds, in the dialog that asks before it is trusted. */
function Found({ certificates, when }: { certificates: readonly TrustedCertificate[]; when: (iso: string) => string }) {
  return (
    <>
      {certificates.map((item) => (
        <dl className="https-details" key={item.id}>
          <div><dt>Name</dt><dd>{item.subject}</dd></div>
          <div><dt>Issued by</dt><dd>{issuerText(item)}</dd></div>
          <div><dt>Valid until</dt><dd>{when(item.validTo)}</dd></div>
          <div><dt>SHA-256</dt><dd className="trusted-fingerprint"><Fingerprint value={item.fingerprint} /></dd></div>
        </dl>
      ))}
      <p>Compare the fingerprint with the one from the person who runs the server. Trust it only if they match.</p>
    </>
  );
}

/** Only when a removal could not finish by itself, which is rare. */
function RestartNotice({ docker }: { docker: boolean }) {
  return (
    <div className="host-override address-restart trusted-restart" role="status" data-testid="trusted-restart-notice">
      <p><strong>Restart NerdGram to finish removing a certificate.</strong> Until then, NerdGram may still trust it.</p>
      <p>Save open work first, then run this {docker ? "on the Docker host" : "in the NerdGram folder"}:</p>
      <CommandBlock title="Restart" command={docker ? "docker restart nerdgram1337" : "npm restart"} />
      <p>Then reload this page.</p>
    </div>
  );
}

export function TrustedServersSettings() {
  const [status, setStatus] = useState<TrustedStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const format = useDateTimeFormat();
  const when = (iso: string) => formatDateTime(iso, { format });

  useEffect(() => {
    let cancelled = false;
    api.trustedServers().then(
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

  const add = (file: File | null) => {
    if (!file) return;
    void run(async () => {
      if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is too large to be a certificate.`);
      const certificate = await fileToBase64(file);
      const { certificates } = await api.checkTrustedServer(certificate);
      const confirmed = await confirmChoice({
        title: certificates.length === 1 ? "Trust this certificate?" : `Trust these ${certificates.length} certificates?`,
        message: certificates.some((item) => item.authority)
          ? "This is a certificate authority. NerdGram will trust every server it signed a certificate for."
          : "NerdGram will trust the server that uses this certificate, and no other.",
        details: <Found certificates={certificates} when={when} />,
        confirmLabel: "Trust",
      });
      if (!confirmed) return;
      const next = await api.addTrustedServer(certificate);
      setStatus(next);
      setNotice(`NerdGram trusts ${next.added.map((item) => item.subject).join(", ")} now. No restart is needed.`);
    });
  };

  const remove = (item: TrustedCertificate) =>
    void run(async () => {
      const confirmed = await confirmChoice({
        title: "Remove this certificate?",
        message: `NerdGram stops trusting ${item.subject}. Git sync or another connection that needs it will fail.`,
        confirmLabel: "Remove",
        danger: true,
      });
      if (!confirmed) return;
      setStatus(await api.removeTrustedServer(item.id));
      setNotice(`${item.subject} is no longer trusted.`);
    });

  const certificates = status?.certificates ?? [];
  const expired = certificates.some((item) => item.expired);

  return (
    <SettingsCard
      id="trusted-servers"
      title="Servers NerdGram trusts"
      summary={certificates.length > 0 ? countText(certificates.length) : "Certificates of servers that NerdGram connects to."}
      badge={expired ? "Expired" : null}
    >
      <p>
        NerdGram checks the certificate of each server it connects to, such as a Git server. Public certificates work
        already. Add one here for a server with a private or self-signed certificate. <DocsLink href={DOCS}>About trusted servers</DocsLink>
      </p>
      <p className="https-help">This is not the certificate of NerdGram itself. That one is under <Link to="#https">HTTPS for NerdGram</Link>.</p>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {notice ? <div className="status-banner" role="status">{notice}</div> : null}
      {status?.problem ? <div className="error-banner" role="alert">{status.problem}</div> : null}
      {status?.restartNeeded ? <RestartNotice docker={status.docker} /> : null}
      {status && !status.supported ? (
        <div className="https-note" role="note">
          This Node.js cannot add certificates while it runs. Update to Node.js 22.19, 24.5, or later, or set <code>NODE_EXTRA_CA_CERTS</code>.
        </div>
      ) : null}

      {certificates.length > 0 ? (
        <section className="trusted-list" aria-label="Trusted certificates">
          {certificates.map((item) => (
            <div className="token-row" key={item.id} data-testid="trusted-row">
              <div>
                <strong>{item.subject}</strong>
                <p>
                  {item.authority ? "Authority. Trusts every server it signed" : "One server"} · {item.expired ? "expired" : "valid until"} {when(item.validTo)}
                </p>
                <p className="trusted-fingerprint"><Fingerprint value={item.fingerprint} /></p>
                {status && !status.local && status.docker ? (
                  <details className="https-restart">
                    <summary>Remove {item.subject}</summary>
                    <p>Run this on the Docker host, then reload this page.</p>
                    <CommandBlock title="Remove it" command={`docker exec nerdgram1337 nerdgram trust remove ${item.id}`} />
                  </details>
                ) : null}
              </div>
              {status?.local ? (
                <div className="token-row-actions">
                  <button type="button" className="btn btn-ghost" disabled={busy} aria-label={`Remove ${item.subject}`} onClick={() => remove(item)}>Remove</button>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ) : status && !status.problem ? (
        <p className="trusted-empty" data-testid="trusted-empty">No certificates added yet. Ones you add appear here, and you can remove them at any time.</p>
      ) : null}

      {status?.supported && status.local ? (
        <CertificateFile
          label="Add a certificate"
          hint="Of the server, or of the authority that signed it. PEM, CRT, CER, DER, or P7B"
          accept=".pem,.crt,.cer,.der,.p7b,.p7c,.txt"
          file={null}
          disabled={busy}
          onChoose={add}
        />
      ) : null}
      {status?.supported && !status.local ? (
        status.docker ? (
          <div className="trusted-steps" data-testid="trusted-docker-steps">
            <h4>Add a certificate</h4>
            <p>Run this on the Docker host, in the folder that holds the certificate. It shows the certificate and changes nothing.</p>
            <CommandBlock title="Check a certificate" command="docker exec -i nerdgram1337 nerdgram trust add - < certificate.pem" />
            <p>If the fingerprint is right, trust it. No restart is needed.</p>
            <CommandBlock title="Trust it" command="docker exec -i nerdgram1337 nerdgram trust add - --yes < certificate.pem" />
            <p className="https-help">In PowerShell, start with <code>Get-Content certificate.pem |</code> and leave out <code>&lt; certificate.pem</code>.</p>
            <DockerBrowserAccess action="add and remove certificates" />
          </div>
        ) : (
          <p>Trusted servers can only be changed on the NerdGram machine. Open NerdGram there by its IP address, such as <code>127.0.0.1</code>, not by a name.</p>
        )
      ) : null}
    </SettingsCard>
  );
}
