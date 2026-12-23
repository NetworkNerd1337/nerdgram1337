import { useEffect, useId, useRef, useState } from "react";
import { api } from "../api";

type FolderPathInputProps = {
  id: string;
  value: string;
  disabled?: boolean;
  placeholder?: string;
  describedBy?: string;
  onChange: (value: string) => void;
};

const WAIT_MS = 120;

/**
 * A path on the NerdGram machine, with the folders that continue it.
 * Up and Down highlight a folder. Enter or Tab opens it and lists what is
 * inside. Any path can still be typed.
 */
export function FolderPathInput({ id, value, disabled = false, placeholder, describedBy, onChange }: FolderPathInputProps) {
  const listId = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ typed: string; folders: { name: string; path: string }[] }>({ typed: "", folders: [] });
  const [highlight, setHighlight] = useState(-1);

  useEffect(() => {
    if (!open || disabled) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api.suggestFolders(value).then(
        ({ folders }) => {
          if (cancelled) return;
          setFound({ typed: value, folders });
          setHighlight(-1);
        },
        // Suggestions are a help. Typing the whole path works without them.
        () => undefined,
      );
    }, WAIT_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [disabled, open, value]);

  useEffect(() => {
    list.current?.children[highlight]?.scrollIntoView?.({ block: "nearest" });
  }, [highlight]);

  const folders = found.typed === value ? found.folders : [];
  const showList = open && !disabled && folders.length > 0;
  const active = showList ? folders[highlight] : undefined;

  const close = () => {
    setOpen(false);
    setHighlight(-1);
  };
  const pick = (path: string) => {
    const separator = path.includes("\\") ? "\\" : "/";
    onChange(path.endsWith(separator) ? path : path + separator);
    setHighlight(-1);
    setOpen(true);
    field.current?.focus();
  };

  return (
    <div className="folder-path">
      <input
        ref={field}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active ? `${listId}-${highlight}` : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setHighlight(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            const step = event.key === "ArrowDown" ? 1 : -1;
            setHighlight((current) => {
              if (folders.length === 0) return -1;
              if (current < 0) return step > 0 ? 0 : folders.length - 1;
              return Math.min(folders.length - 1, Math.max(0, current + step));
            });
          } else if (event.key === "Escape" && showList) {
            event.preventDefault();
            close();
          } else if ((event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) && active) {
            event.preventDefault();
            pick(active.path);
          }
        }}
      />
      {showList ? (
        <ul className="tag-suggestions" id={listId} ref={list} role="listbox" aria-label="Folders">
          {folders.map((folder, index) => (
            <li key={folder.path} id={`${listId}-${index}`} role="option" aria-selected={index === highlight}>
              <button
                type="button"
                tabIndex={-1}
                className={index === highlight ? "is-active" : ""}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(folder.path)}
              >
                {folder.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
