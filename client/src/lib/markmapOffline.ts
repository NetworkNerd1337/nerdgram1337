/**
 * The parts of markmap-common this app uses.
 * The upstream module builds remote script URLs. This copy does not.
 */

export class Hook {
  private listeners: ((...args: unknown[]) => void)[] = [];

  tap(fn: (...args: unknown[]) => void): () => void {
    this.listeners.push(fn);
    return () => this.revoke(fn);
  }

  revoke(fn: (...args: unknown[]) => void): void {
    const index = this.listeners.indexOf(fn);
    if (index >= 0) this.listeners.splice(index, 1);
  }

  revokeAll(): void {
    this.listeners.splice(0);
  }

  call(...args: unknown[]): void {
    for (const fn of this.listeners) fn(...args);
  }
}

export class UrlBuilder {
  getFullUrl(path: string): string {
    return path;
  }
}

const uniqId = Math.random().toString(36).slice(2, 8);
let globalIndex = 0;

export function getId(): string {
  globalIndex += 1;
  return `mm-${uniqId}-${globalIndex}`;
}

export function noop(): void {}

export function walkTree<T extends { children?: T[] }>(
  tree: T,
  callback: (item: T, next: () => void, parent?: T) => void,
): void {
  const walk = (item: T, parent?: T) =>
    callback(
      item,
      () => {
        item.children?.forEach((child) => walk(child, item));
      },
      parent,
    );
  walk(tree);
}

export function addClass(className: string, ...rest: string[]): string {
  const classList = (className || "").split(" ").filter(Boolean);
  for (const item of rest) {
    if (item && !classList.includes(item)) classList.push(item);
  }
  return classList.join(" ");
}

export function debounce<T extends (...args: never[]) => unknown>(fn: T, time: number): (...args: Parameters<T>) => ReturnType<T> | undefined {
  let timer = 0;
  let last: ReturnType<T> | undefined;
  return (...args: Parameters<T>) => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = 0;
      last = fn(...args) as ReturnType<T>;
    }, time);
    return last;
  };
}

export function loadCSS(): Promise<void> {
  return Promise.resolve();
}

export function loadJS(): Promise<void> {
  return Promise.resolve();
}
