import type { UpdateStatus } from "../types";

const WATCHTOWER_DOCS = "https://containrrr.dev/watchtower/";

type Guide = NonNullable<UpdateStatus["docker"]>;

/** Copy-ready Docker upgrade commands. The detected way is open. The others collapse. */
export function DockerUpgradeSteps({
  guide,
  copied,
  onCopy,
}: {
  guide: Guide;
  copied: string | null;
  onCopy: (command: string) => Promise<void>;
}) {
  const generic = !guide.variants || guide.unsureLabel;
  return (
    <>
      {guide.unsureLabel ? <p className="update-unsure">{guide.unsureLabel}</p> : null}
      {generic ? (
        <>
          {guide.variants
            ?.filter((variant) => variant.id === "pin" && variant.highlighted)
            .map((variant) => (
              <Variant key={variant.id} variant={variant} copied={copied} onCopy={onCopy} />
            ))}
          <h4>docker run</h4>
          {guide.steps.map((step) => (
            <CommandBlock key={step.title} title={step.title} command={step.command} copied={copied} onCopy={onCopy} />
          ))}
          <h4>Docker Compose</h4>
          {guide.composeNote ? <p>{guide.composeNote}</p> : null}
          {guide.compose.map((step) => (
            <CommandBlock key={step.title} title={step.title} command={step.command} copied={copied} onCopy={onCopy} />
          ))}
        </>
      ) : (
        guide.variants?.map((variant) => (
          <Variant key={variant.id} variant={variant} copied={copied} onCopy={onCopy} />
        ))
      )}
      <p className="update-persist">{guide.persistNote}</p>
      {guide.watchtowerNote ? (
        <p className="update-watchtower">
          {guide.watchtowerNote}{" "}
          <a href={WATCHTOWER_DOCS} target="_blank" rel="noreferrer noopener">
            Watchtower
          </a>
        </p>
      ) : null}
    </>
  );
}

function Variant({
  variant,
  copied,
  onCopy,
}: {
  variant: NonNullable<Guide["variants"]>[number];
  copied: string | null;
  onCopy: (command: string) => Promise<void>;
}) {
  const body = (
    <>
      {variant.note ? <p>{variant.note}</p> : null}
      {variant.steps.map((step) => (
        <CommandBlock key={`${variant.id}-${step.title}`} title={step.title} command={step.command} copied={copied} onCopy={onCopy} />
      ))}
    </>
  );
  if (variant.highlighted) {
    return (
      <section className="update-variant is-detected">
        <h4>{variant.title}</h4>
        {body}
      </section>
    );
  }
  return (
    <details className="update-variant">
      <summary>{variant.title}</summary>
      {body}
    </details>
  );
}

function CommandBlock({
  title,
  command,
  copied,
  onCopy,
}: {
  title: string;
  command: string;
  copied: string | null;
  onCopy: (command: string) => Promise<void>;
}) {
  return (
    <div className="update-command">
      <div className="update-command-head">
        <span>{title}</span>
        <button type="button" className="btn" onClick={() => void onCopy(command)}>
          {copied === command ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        <code>{command}</code>
      </pre>
    </div>
  );
}
