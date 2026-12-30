import { useId, useState } from "react";
import { DEFAULT_KEY_SIZE, KEY_SIZES, parseNames } from "../lib/httpsGuide";
import type { HttpsRequestDetails, HttpsSigningRequest } from "../types";
import { CertificateFile } from "./CertificateFile";

const CERTIFICATE_FILES = ".pem,.crt,.cer,.der,.p7b,.p7c,.txt";

export type RequestDraft = Omit<HttpsRequestDetails, "names"> & { names: string };
export const EMPTY_DRAFT: Omit<RequestDraft, "names"> = { keySize: DEFAULT_KEY_SIZE, organization: "", city: "", state: "", country: "" };

/** Why the request cannot be made yet, or what to send. */
export function readDraft(draft: RequestDraft): { details: HttpsRequestDetails | null; invalid: string[]; badCountry: boolean } {
  const { names, invalid } = parseNames(draft.names);
  const badCountry = draft.country.trim() !== "" && !/^[a-z]{2}$/i.test(draft.country.trim());
  return { details: names.length > 0 && invalid.length === 0 && !badCountry ? { ...draft, names } : null, invalid, badCountry };
}

export function RequestForm({ draft, disabled, onChange }: { draft: RequestDraft; disabled: boolean; onChange: (draft: RequestDraft) => void }) {
  const ids = useId();
  const { invalid, badCountry } = readDraft(draft);
  const set = (part: Partial<RequestDraft>) => onChange({ ...draft, ...part });
  return (
    <div className="https-generate" data-testid="https-request-form">
      <p>
        NerdGram makes a private key and a signing request (CSR) for it. Send the request to a public authority or your company's CA, then add the
        certificate that comes back. The private key never leaves this machine.
      </p>
      <label htmlFor={`${ids}-names`}>Names and addresses people use to open NerdGram, separated by commas</label>
      <input
        id={`${ids}-names`}
        type="text"
        value={draft.names}
        placeholder="nerdgram.example"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        disabled={disabled}
        aria-invalid={invalid.length > 0}
        aria-describedby={`${ids}-names-help`}
        onChange={(event) => set({ names: event.target.value })}
      />
      <p id={`${ids}-names-help`} className={invalid.length > 0 ? "update-error" : "https-help"} role={invalid.length > 0 ? "alert" : undefined}>
        {invalid.length > 0
          ? `Not a name or address: ${invalid.join(", ")}`
          : "Public authorities refuse localhost, private addresses, and internal names. A company CA may accept them. Nothing is added for you."}
      </p>
      <label htmlFor={`${ids}-size`}>Key size</label>
      <select id={`${ids}-size`} value={draft.keySize} disabled={disabled} aria-describedby={`${ids}-size-help`} onChange={(event) => set({ keySize: Number(event.target.value) })}>
        {KEY_SIZES.map((size) => <option key={size} value={size}>RSA {size} bits</option>)}
      </select>
      <p id={`${ids}-size-help`} className="https-help">
        {draft.keySize === 8192 ? "Many public authorities refuse a key this large, and making it can take a minute or more." : "Authorities and current browsers accept this size."}
      </p>
      <fieldset className="https-subject">
        <legend>About your organization (optional)</legend>
        <p className="https-help">Some authorities ask for these. Leave them empty otherwise.</p>
        <div className="sync-server-fields">
          <div>
            <label htmlFor={`${ids}-organization`}>Organization</label>
            <input id={`${ids}-organization`} type="text" maxLength={64} autoComplete="off" value={draft.organization} disabled={disabled} onChange={(event) => set({ organization: event.target.value })} />
          </div>
          <div>
            <label htmlFor={`${ids}-city`}>City</label>
            <input id={`${ids}-city`} type="text" maxLength={128} autoComplete="off" value={draft.city} disabled={disabled} onChange={(event) => set({ city: event.target.value })} />
          </div>
          <div>
            <label htmlFor={`${ids}-state`}>State or region</label>
            <input id={`${ids}-state`} type="text" maxLength={128} autoComplete="off" value={draft.state} disabled={disabled} onChange={(event) => set({ state: event.target.value })} />
          </div>
          <div>
            <label htmlFor={`${ids}-country`}>Country code, two letters</label>
            <input
              id={`${ids}-country`}
              type="text"
              maxLength={2}
              placeholder="US"
              autoComplete="off"
              spellCheck={false}
              value={draft.country}
              disabled={disabled}
              aria-invalid={badCountry}
              aria-describedby={badCountry ? `${ids}-country-help` : undefined}
              onChange={(event) => set({ country: event.target.value })}
            />
            {badCountry ? <p id={`${ids}-country-help`} className="update-error" role="alert">Use two letters, such as US.</p> : null}
          </div>
        </div>
      </fieldset>
    </div>
  );
}

type WaitingRequestProps = {
  request: HttpsSigningRequest;
  /** False on another computer, which can only see that it waits. */
  local: boolean;
  canInstall: boolean;
  active: boolean;
  busy: boolean;
  when: (iso: string) => string;
  onChoose: (file: File) => boolean;
  onInstall: (certificate: File, ca: File | null) => void;
  onDelete: () => void;
};

/** A request that was made, until its certificate is installed or it is deleted. */
export function WaitingRequest({ request, local, canInstall, active, busy, when, onChoose, onInstall, onDelete }: WaitingRequestProps) {
  const ids = useId();
  const [certificate, setCertificate] = useState<File | null>(null);
  const [ca, setCa] = useState<File | null>(null);
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const remove = <button type="button" className="btn btn-ghost" disabled={busy} onClick={onDelete}>Delete request</button>;

  if (request.damaged) {
    return (
      <section className="https-request" aria-labelledby={`${ids}-title`} data-testid="https-request">
        <h4 id={`${ids}-title`}>The signing request cannot be read</h4>
        <p>Its file is damaged, so a certificate made from it cannot be installed. {local ? "Delete it, then create a new one." : "Delete it on the NerdGram machine."}</p>
        {local ? <div className="modal-actions https-actions">{remove}</div> : null}
      </section>
    );
  }

  const { organization, city, state, country } = request.subject;
  const about = [organization, city, state, country].filter(Boolean).join(", ");
  const csr = request.csr;
  const copy = () => {
    if (!csr || !navigator.clipboard) {
      setCopied("failed");
      return;
    }
    void navigator.clipboard.writeText(csr).then(() => setCopied("copied"), () => setCopied("failed"));
  };

  return (
    <section className="https-request" aria-labelledby={`${ids}-title`} data-testid="https-request">
      <h4 id={`${ids}-title`}>Waiting for a signed certificate</h4>
      <dl className="https-details">
        <div><dt>Asks for</dt><dd>{request.names.join(", ")}</dd></div>
        {about ? <div><dt>Organization</dt><dd>{about}</dd></div> : null}
        <div><dt>Key</dt><dd>RSA {request.keySize} bits, kept on the NerdGram machine</dd></div>
        <div><dt>Created</dt><dd>{when(request.createdAt)}</dd></div>
      </dl>
      {local ? (
        <>
          <h5>1. Send the request to your authority</h5>
          <p>Upload the file, or paste the text. It holds no secret.</p>
          <div className="modal-actions https-actions https-request-actions">
            <a className="btn btn-ghost" href="/api/https/request" download="nerdgram.csr">Download CSR</a>
            <button type="button" className="btn btn-ghost" onClick={copy}>{copied === "copied" ? "Copied" : "Copy CSR"}</button>
            {remove}
          </div>
          <span className="sr-only" role="status">{copied === "copied" ? "Copied" : ""}</span>
          {copied === "failed" ? <p className="update-error" role="alert">Could not copy. Download the file instead.</p> : null}
        </>
      ) : (
        <p>It can be downloaded, used, or deleted only on the NerdGram machine.</p>
      )}
      {local && canInstall ? (
        <>
          <h5>2. Add the certificate that comes back</h5>
          <div className="https-files">
            <CertificateFile
              label="Signed certificate"
              hint="Made from this request. PEM, CRT, CER, DER, or P7B"
              accept={CERTIFICATE_FILES}
              file={certificate}
              disabled={busy}
              onChoose={(file) => {
                if (file && onChoose(file)) setCertificate(file);
              }}
            />
            <CertificateFile
              label="CA chain"
              hint="Intermediate and CA certificates. Optional when the first file holds them"
              accept={CERTIFICATE_FILES}
              file={ca}
              disabled={busy}
              onChoose={(file) => {
                if (file && onChoose(file)) setCa(file);
              }}
            />
          </div>
          <p className="https-help">NerdGram checks that the certificate was made from this request. Once it is installed, the request is deleted.</p>
          <div className="modal-actions https-actions">
            <button type="button" className="btn btn-primary" disabled={busy || !certificate} onClick={() => certificate && onInstall(certificate, ca)}>
              {active ? "Check and use certificate" : "Check and install"}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
