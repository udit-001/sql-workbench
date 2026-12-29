import { ImportModal } from "../src/ui/import-modal";

type Listener = (event: unknown) => void;

export class FakeElement {
  readonly classList = {
    names: new Set<string>(),
    add: (...names: string[]) => {
      for (const name of names) this.classList.names.add(name);
    },
    remove: (...names: string[]) => {
      for (const name of names) this.classList.names.delete(name);
    },
    contains: (name: string) => this.classList.names.has(name),
  };
  readonly listeners = new Map<string, Listener[]>();
  readonly children: unknown[] = [];
  disabled = false;
  hidden = false;
  checked = true;
  value = "";
  textContent = "";
  className = "";

  constructor(readonly root: { activeElement: FakeElement | null }) {}

  addEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  replaceChildren(...children: unknown[]): void {
    this.children.splice(0, this.children.length, ...children);
  }

  append(...children: unknown[]): void {
    this.children.push(...children);
  }

  focus(): void {
    this.root.activeElement = this;
  }

  getRootNode(): { activeElement: FakeElement | null } {
    return this.root;
  }

  querySelectorAll(): FakeElement[] {
    return [];
  }
}

export class FakeDocument {
  activeElement: FakeElement | null = null;
  private readonly listeners = new Map<string, Listener[]>();

  createElement(): FakeElement {
    return new FakeElement(this);
  }

  addEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    this.listeners.set(type, listeners.filter((entry) => entry !== listener));
  }

  dispatchKey(key: string): void {
    for (const listener of this.listeners.get("keydown") ?? []) {
      listener({ key, shiftKey: false, preventDefault() {} });
    }
  }
}

export function deferred(): {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
} {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const previousDocument = (globalThis as { document?: unknown }).document;
const previousWindow = (globalThis as { window?: unknown }).window;

export function restoreGlobals(): void {
  const globals = globalThis as { document?: unknown; window?: unknown };
  if (previousDocument === undefined) delete globals.document;
  else globals.document = previousDocument;
  if (previousWindow === undefined) delete globals.window;
  else globals.window = previousWindow;
}

export function setupImportModal() {
  const document = new FakeDocument();
  const timers: Array<() => void> = [];
  const globals = globalThis as { document?: unknown; window?: unknown };
  globals.document = document;
  globals.window = {
    setTimeout: (callback: () => void) => {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout: (id: number) => {
      timers[id - 1] = () => {};
    },
  };

  const elements = {
    overlay: document.createElement(),
    fileMeta: document.createElement(),
    preview: document.createElement(),
    nameInput: document.createElement(),
    delimiterSelect: document.createElement(),
    headerCheckbox: document.createElement(),
    importButton: document.createElement(),
    cancelButton: document.createElement(),
    errorBox: document.createElement(),
  };
  const modal = new ImportModal(elements as unknown as ConstructorParameters<typeof ImportModal>[0]);
  return {
    document,
    elements,
    modal,
    flushTimers: () => {
      while (timers.length > 0) timers.shift()?.();
    },
  };
}
