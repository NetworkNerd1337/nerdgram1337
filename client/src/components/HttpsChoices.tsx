import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CertificateFile } from "./CertificateFile";
import { DocsLink } from "./DocsLink";

const CERTIFICATE_FILES = ".pem,.crt,.cer,.der,.p7b,.p7c,.txt";
const DOCS = "/docs/docs/https.md";

/** The result a person wants, not the files they have. */
export type HttpsWay = "quick" | "ca" | "own" | "authority";
export type UploadField = "certificate" | "key" | "ca" | "pfx";
export type UploadFormat = "files" | "pfx";

type HttpsChoiceProps = {
  group: string;
  title: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChoose: () => void;
  /** The steps for this choice, shown only while it is selected. */
  children: ReactNode;
};

export function HttpsChoice({ group, title, hint, checked, disabled = false, onChoose, children }: HttpsChoiceProps) {
  const id = useId();
  return (
    <div className={checked ? "https-choice is-selected" : "https-choice"}>
      <label className="https-choice-head">
        <input type="radio" name={group} checked={checked} disabled={disabled} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`} onChange={onChoose} />
        <span>
          <strong id={`${id}-title`}>{title}</strong>
          <span id={`${id}-hint`}>{hint}</span>
        </span>
      </label>
      {checked ? <div className="https-choice-body" role="group" aria-labelledby={`${id}-title`}>{children}</div> : null}
    </div>
  );
}

type UploadFormProps = {
  /** The files come from the guide, so their names are known. */
  fromGuide: boolean;
  format: UploadFormat;
  files: Partial<Record<UploadField, File>>;
  password: string;
  disabled: boolean;
  onFormat: (format: UploadFormat) => void;
  onChoose: (field: UploadField, file: File | null) => void;
  onPassword: (password: string) => void;
};

export function UploadForm({ fromGuide, format, files, password, disabled, onFormat, onChoose, onPassword }: UploadFormProps) {
  const ids = useId();
  const pfx = format === "pfx";
  return (
    <>
      <fieldset className="https-kind">
        <legend className={fromGuide ? "sr-only" : undefined}>{fromGuide ? "Which files did it make?" : "Which files do you have?"}</legend>
        <label className="sync-check">
          <input type="radio" name={`${ids}-format`} checked={!pfx} disabled={disabled} onChange={() => onFormat("files")} />
          <span>A certificate and a private key</span>
        </label>
        <label className="sync-check">
          <input type="radio" name={`${ids}-format`} checked={pfx} disabled={disabled} onChange={() => onFormat("pfx")} />
          <span>One PFX file with both</span>
        </label>
      </fieldset>
      <div className="https-files">
        {pfx ? (
          <CertificateFile label="PFX file" hint={fromGuide ? "server.pfx" : "PFX or P12"} accept=".pfx,.p12,.pkcs12" file={files.pfx ?? null} disabled={disabled} onChoose={(file) => onChoose("pfx", file)} />
        ) : (
          <>
            <CertificateFile label="Identity certificate" hint={fromGuide ? "server.crt" : "For this machine. PEM, CRT, CER, DER, or P7B"} accept={CERTIFICATE_FILES} file={files.certificate ?? null} disabled={disabled} onChoose={(file) => onChoose("certificate", file)} />
            <CertificateFile label="Private key" hint={fromGuide ? "server.key. Not ca.key" : "Belongs to that certificate. PEM, KEY, or DER"} accept=".pem,.key,.der,.pk8,.p8,.txt" file={files.key ?? null} disabled={disabled} onChoose={(file) => onChoose("key", file)} />
          </>
        )}
        <CertificateFile
          label="CA certificate"
          hint={fromGuide ? (pfx ? "ca.cer" : "ca.crt") : pfx ? "Signed the certificate. Optional when the PFX holds it" : "Signed the certificate. With intermediates, if any"}
          accept={CERTIFICATE_FILES}
          file={files.ca ?? null}
          disabled={disabled}
          onChoose={(file) => onChoose("ca", file)}
        />
      </div>
      {fromGuide ? null : (
        <p className="https-help">
          These files are for NerdGram's own certificate. To trust another server, such as a company Git server, use{" "}
          <Link to="#trusted-servers">Servers NerdGram trusts</Link>.
        </p>
      )}
      {fromGuide && !pfx ? null : (
        <>
          <label htmlFor={`${ids}-password`}>{pfx ? "PFX password" : "Private key password, if it has one"}</label>
          <input id={`${ids}-password`} type="password" autoComplete="off" value={password} disabled={disabled} onChange={(event) => onPassword(event.target.value)} />
        </>
      )}
    </>
  );
}

/** A container reads its certificate from files on the host, so every choice there ends with the same steps. */
export function DockerSteps({ way, guideButton }: { way: Exclude<HttpsWay, "quick">; guideButton: ReactNode }) {
  const key = way === "authority" ? "request.key" : "server.key";
  return (
    <ol className="sync-steps" data-testid="https-docker-steps">
      {way === "ca" ? <li>On the host, make the CA and the certificate. {guideButton}</li> : null}
      {way === "authority" ? <li>On the host, make a private key and a signing request (CSR), and send the request to your authority. {guideButton}</li> : null}
      <li>
        {way === "authority" ? "When the certificate comes back, put it" : way === "ca" ? "Put the new files" : "On the host, put the files"} in a folder that uid 1001 can read, such as{" "}
        <code>/srv/nerdgram-certs</code>.{way === "ca" ? <> Leave <code>ca.key</code> out.</> : way === "authority" ? <> Add <code>request.key</code> and the CA chain.</> : null}
      </li>
      <li>Mount it: <code>-v /srv/nerdgram-certs:/certs:ro</code></li>
      <li>
        Name each file:
        <code className="https-variable">-e NERDGRAM_TLS_CERT=<wbr />/certs/server.crt</code>
        <code className="https-variable">-e NERDGRAM_TLS_KEY=<wbr />/certs/{key}</code>
        <code className="https-variable">-e NERDGRAM_TLS_CA=<wbr />/certs/ca.crt</code>
        {way === "authority" ? null : <>For a PFX file, see <DocsLink href={`${DOCS}#set-it-up-with-files`}>all the variables</DocsLink>.</>}
      </li>
      <li>Replace the container. <strong>How to restart NerdGram</strong> below has the commands. <DocsLink href={`${DOCS}#docker`}>Example for Compose</DocsLink></li>
      {way === "ca" ? <li>On each device, trust the CA certificate once. The last step of the guide has the command.</li> : null}
    </ol>
  );
}
