import { afterEach, describe, expect, it } from "vitest";
import { ImportModal, type ImportSelection } from "../src/ui/import-modal";

type Listener = (event: unknown) => void;

class FakeElement {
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

class FakeDocument {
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

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (reason: unknown) => void } {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const previousDocument = (globalThis as { document?: unknown }).document;
const previousWindow = (globalThis as { window?: unknown }).window;

afterEach(() => {
  const globals = globalThis as { document?: unknown; window?: unknown };
  if (previousDocument === undefined) delete globals.document;
  else globals.document = previousDocument;
  if (previousWindow === undefined) delete globals.window;
  else globals.window = previousWindow;
});

function setup() {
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

const CSV = "id,name\n1,Ada\n2,Lin";

describe("ImportModal import lifecycle", () => {
  it("is a no-op for close and Escape while an import is in flight", async () => {
    const { document, elements, modal, flushTimers } = setup();
    const gate = deferred();
    let received: ImportSelection | undefined;
    let importedHookRan = false;
    let closingWhenHookRan = false;

    modal.onExecute(
      (selection) => {
        received = selection;
        return gate.promise;
      },
      () => {
        importedHookRan = true;
        closingWhenHookRan = elements.overlay.classList.contains("closing");
      },
    );
    await modal.openFor("people.csv", CSV);

    elements.importButton.dispatch("click");

    expect(received?.tableName).toBe("people");
    expect(elements.importButton.disabled).toBe(true);
    expect(elements.importButton.textContent).toBe("Importing…");
    expect(elements.cancelButton.disabled).toBe(true);
    expect(elements.nameInput.disabled).toBe(true);

    modal.close();
    document.dispatchKey("Escape");
    elements.cancelButton.dispatch("click");
    expect(modal.isOpen()).toBe(true);
    expect(elements.overlay.classList.contains("closing")).toBe(false);

    gate.resolve();
    await flush();

    expect(importedHookRan).toBe(true);
    expect(closingWhenHookRan).toBe(true);
    expect(elements.overlay.classList.contains("closing")).toBe(true);
    flushTimers();
    expect(modal.isOpen()).toBe(false);
  });

  it("reopens the controls and shows the error in the open modal when an import fails", async () => {
    const { elements, modal, flushTimers } = setup();
    const gate = deferred();
    let importedHookRan = false;

    modal.onExecute(() => gate.promise, () => {
      importedHookRan = true;
    });
    await modal.openFor("people.csv", CSV);
    elements.importButton.dispatch("click");

    gate.reject(new Error("people is already in use — pick another table name."));
    await flush();

    expect(modal.isOpen()).toBe(true);
    expect(elements.overlay.classList.contains("closing")).toBe(false);
    expect(elements.errorBox.hidden).toBe(false);
    expect(elements.errorBox.textContent).toBe("people is already in use — pick another table name.");
    expect(elements.cancelButton.disabled).toBe(false);
    expect(elements.importButton.disabled).toBe(false);
    expect(elements.importButton.textContent).toBe("Import 2 rows");
    expect(elements.nameInput.disabled).toBe(false);
    expect(importedHookRan).toBe(false);

    modal.close();
    expect(elements.overlay.classList.contains("closing")).toBe(true);
    flushTimers();
    expect(modal.isOpen()).toBe(false);
  });
});
