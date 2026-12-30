import fs from "node:fs";
import path from "node:path";

type AnyFn = (...args: unknown[]) => unknown;

/**
 * Make one folder treat `Core.mmd` and `core.mmd` as the same file, as macOS
 * and Windows do. It wraps the calls NerdGram and the Git library make, so the
 * tests run on Linux. Returns the function that puts the calls back.
 */
export function foldNames(root: string): () => void {
  const real = { readdirSync: fs.readdirSync };
  const onDisk = (value: unknown): unknown => {
    if (typeof value !== "string") return value;
    const abs = path.resolve(value);
    if (!abs.startsWith(root + path.sep)) return value;
    let at = root;
    for (const name of abs.slice(root.length + 1).split(path.sep)) {
      let names: string[] = [];
      try {
        names = real.readdirSync.call(fs, at) as unknown as string[];
      } catch {
        /* The folder is not there yet. */
      }
      const found = names.includes(name) ? name : names.find((item) => item.toLowerCase() === name.toLowerCase());
      at = path.join(at, found ?? name);
    }
    return at;
  };
  const undo: (() => void)[] = [];
  const wrap = (target: object, name: string, change: (original: AnyFn) => AnyFn) => {
    const holder = target as Record<string, AnyFn>;
    const original = holder[name];
    holder[name] = change(original);
    undo.push(() => {
      holder[name] = original;
    });
  };
  const first = ["readFile", "writeFile", "stat", "lstat", "access", "open", "rm", "rmdir", "unlink", "mkdir", "readdir", "utimes", "chmod"];
  for (const target of [fs.promises, fs]) {
    for (const name of first) wrap(target, name, (original) => (file, ...rest) => original.call(target, onDisk(file), ...rest));
  }
  for (const name of ["existsSync", "statSync", "lstatSync", "readFileSync", "mkdirSync"]) {
    wrap(fs, name, (original) => (file, ...rest) => original.call(fs, onDisk(file), ...rest));
  }
  // The folder of the new name is looked up. The last part is written as it was asked for.
  wrap(fs.promises, "rename", (original) => async (from, to) => {
    const source = String(onDisk(from));
    const old = String(onDisk(to));
    const target = path.join(String(onDisk(path.dirname(String(to)))), path.basename(String(to)));
    if (old !== target && old !== source && fs.existsSync(old)) await fs.promises.unlink(old);
    return original.call(fs.promises, source, target);
  });
  return () => {
    for (const step of undo.reverse()) step();
  };
}
