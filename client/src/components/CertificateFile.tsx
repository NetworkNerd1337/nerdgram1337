import { useId, useState } from "react";

type CertificateFileProps = {
  label: string;
  hint: string;
  accept: string;
  file: File | null;
  disabled?: boolean;
  onChoose: (file: File | null) => void;
};

/** One file to click or drop on. The whole box is the label, and the real input takes the keyboard. */
export function CertificateFile({ label, hint, accept, file, disabled = false, onChoose }: CertificateFileProps) {
  const id = useId();
  const [over, setOver] = useState(false);
  return (
    <label
      className={`https-file${file ? " is-chosen" : ""}${over ? " is-over" : ""}`}
      htmlFor={id}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const dropped = event.dataTransfer.files[0];
        if (dropped && !disabled) onChoose(dropped);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M6 3h8l4 4v14H6z" />
        <path d="M14 3v4h4" />
        {file ? <path d="m9 14 2.2 2.2L15.5 12" /> : <path d="M12 17v-6m-2.6 2.6L12 11l2.6 2.6" />}
      </svg>
      <span className="https-file-text">
        <strong>{label}</strong>
        <span id={`${id}-hint`}>{file ? file.name : hint}</span>
      </span>
      <span className="https-file-button" aria-hidden="true">{file ? "Change" : "Choose"}</span>
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        aria-label={label}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) onChoose(chosen);
          // The same file can be chosen again after it was replaced on disk.
          event.target.value = "";
        }}
      />
    </label>
  );
}
