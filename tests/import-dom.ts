import { parseCsv } from "../src/bench-kit/csv";
import type { CsvAnalyzer } from "../src/bench-kit/csv-worker";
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
    toggle: (name: string, force?: boolean) => {
      const next = force ?? !this.classList.names.has(name);
      if (next) this.classList.names.add(name);
      else this.classList.names.delete(name);
      return next;
    },
  };
  readonly listeners = new Map<string, Listener[]>();
  readonly children: unknown[] = [];
  readonly attrs = new Map<string, string>();
  readonly style = { setProperty: (_name: string, _value: string) => {} };
  parentElement: FakeElement | null = null;
  scrollHeight = 0;
  focusables: FakeElement[] = [];
  disabled = false;
  hidden = false;
  checked = true;
  value = "";
  textContent = "";
  title = "";
  className = "";

  constructor(readonly root: { activeElement: FakeElement | null }) {}

  addEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    this.listeners.set(type, listeners.filter((entry) => entry !== listener));
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  replaceChildren(...children: unknown[]): void {
    this.children.splice(0, this.children.length);
    this.append(...children);
  }

  append(...children: unknown[]): void {
    for (const child of children) {
      if (child instanceof FakeFragment) {
        this.append(...child.children);
        continue;
      }
      if (child instanceof FakeElement) child.parentElement = this;
      this.children.push(child);
    }
  }

  click(): void {
    this.dispatch("click");
  }

  focus(): void {
    this.root.activeElement = this;
  }

  getRootNode(): { activeElement: FakeElement | null } {
    return this.root;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name) || (name === "disabled" && this.disabled);
  }

  contains(candidate: FakeElement): boolean {
    return this.children.includes(candidate) || this.focusables.includes(candidate);
  }

  querySelectorAll(): FakeElement[] {
    return this.focusables;
  }
}

export class FakeFragment {
  readonly children: unknown[] = [];

  append(...children: unknown[]): void {
    this.children.push(...children);
  }
}

export class FakeDocument {
  activeElement: FakeElement | null = null;
  private readonly listeners = new Map<string, Listener[]>();

  createElement(_tag?: string): FakeElement {
    return new FakeElement(this);
  }

  createDocumentFragment(): FakeFragment {
    return new FakeFragment();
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

  dispatchKey(key: string, opts: { shiftKey?: boolean } = {}) {
    const event = {
      key,
      shiftKey: opts.shiftKey ?? false,
      defaultPrevented: false,
      preventDefault() {
        event.defaultPrevented = true;
      },
      stopPropagation() {},
    };
    for (const listener of this.listeners.get("keydown") ?? []) {
      listener(event);
    }
    return event;
  }
}

export function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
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

export function parseAnalyzer(): CsvAnalyzer {
  return {
    async analyze(text, options) {
      const parsed = parseCsv(text, options);
      return {
        columns: parsed.columns,
        rowCount: parsed.rows.length,
        previewRows: parsed.rows.slice(0, 5),
      };
    },
    cancel() {},
  };
}

export function setupImportModal(analyzer: CsvAnalyzer = parseAnalyzer()) {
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
    cancelAllButton: document.createElement(),
    errorBox: document.createElement(),
  };
  elements.overlay.focusables = [
    elements.nameInput,
    elements.delimiterSelect,
    elements.headerCheckbox,
    elements.cancelAllButton,
    elements.cancelButton,
    elements.importButton,
  ];
  const modal = new ImportModal(
    elements as unknown as ConstructorParameters<typeof ImportModal>[0],
    analyzer,
  );
  return {
    document,
    elements,
    modal,
    flushTimers: () => {
      while (timers.length > 0) timers.shift()?.();
    },
  };
}
