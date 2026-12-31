import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfirmDialog } from "../src/ui/confirm-dialog";

type Listener = (event: unknown) => void;

class FakeClassList {
  readonly names = new Set<string>();
  add(...names: string[]): void {
    for (const name of names) this.names.add(name);
  }
  remove(...names: string[]): void {
    for (const name of names) this.names.delete(name);
  }
  contains(name: string): boolean {
    return this.names.has(name);
  }
}

class FakeElement {
  readonly classList = new FakeClassList();
  readonly children: FakeElement[] = [];
  readonly attrs = new Map<string, string>();
  private readonly listeners: Array<{ type: string; listener: Listener; capture: boolean }> = [];
  disabled = false;
  hidden = false;
  textContent = "";
  constructor(private readonly root: { activeElement: FakeElement | null }) {}

  addEventListener(type: string, listener: Listener, capture = false): void {
    this.listeners.push({ type, listener, capture });
  }

  removeEventListener(type: string, listener: Listener, capture = false): void {
    const index = this.listeners.findIndex(
      (entry) => entry.type === type && entry.listener === listener && entry.capture === capture,
    );
    if (index !== -1) this.listeners.splice(index, 1);
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const entry of [...this.listeners]) {
      if (entry.type === type) entry.listener(event);
    }
  }

  append(...children: FakeElement[]): void {
    this.children.push(...children);
  }

  focus(): void {
    this.root.activeElement = this;
  }

  contains(candidate: FakeElement): boolean {
    return candidate === this || this.children.includes(candidate);
  }

  getRootNode(): { activeElement: FakeElement | null } {
    return this.root;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name) || (name === "disabled" && this.disabled);
  }

  listenerCount(type: string): number {
    return this.listeners.filter((entry) => entry.type === type).length;
  }
}

class FakeDocument {
  activeElement: FakeElement | null = null;
  private readonly listeners: Array<{ type: string; listener: Listener; capture: boolean }> = [];

  createElement(): FakeElement {
    return new FakeElement(this);
  }

  addEventListener(type: string, listener: Listener, capture = false): void {
    this.listeners.push({ type, listener, capture });
  }

  removeEventListener(type: string, listener: Listener, capture = false): void {
    const index = this.listeners.findIndex(
      (entry) => entry.type === type && entry.listener === listener && entry.capture === capture,
    );
    if (index !== -1) this.listeners.splice(index, 1);
  }

  listenerCount(type: string): number {
    return this.listeners.filter((entry) => entry.type === type).length;
  }

  dispatchKey(key: string, options: { shiftKey?: boolean } = {}) {
    const event = {
      key,
      shiftKey: options.shiftKey ?? false,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        event.defaultPrevented = true;
      },
      stopPropagation() {
        event.propagationStopped = true;
      },
    };
    const captureListeners = this.listeners.filter(
      (entry) => entry.type === "keydown" && entry.capture,
    );
    const bubbleListeners = this.listeners.filter(
      (entry) => entry.type === "keydown" && !entry.capture,
    );
    for (const entry of [...captureListeners]) {
      entry.listener(event);
      if (event.propagationStopped) return event;
    }
    for (const entry of [...bubbleListeners]) entry.listener(event);
    return event;
  }
}

function setup() {
  const document = new FakeDocument();
  vi.stubGlobal("document", document);
  const overlay = document.createElement();
  const title = document.createElement();
  const message = document.createElement();
  const cancelButton = document.createElement();
  const okButton = document.createElement();
  overlay.append(cancelButton, okButton);
  const dialog = createConfirmDialog({
    overlay: overlay as unknown as HTMLElement,
    title: title as unknown as HTMLElement,
    message: message as unknown as HTMLElement,
    cancelButton: cancelButton as unknown as HTMLButtonElement,
    okButton: okButton as unknown as HTMLButtonElement,
  });
  return { document, overlay, title, message, cancelButton, okButton, dialog };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("confirm dialog", () => {
  it("fills the alertdialog content, defaults focus to Cancel, and confirms", async () => {
    const ctx = setup();
    const result = ctx.dialog.ask({
      title: "Switch to Bookshop?",
      message: "Table and data changes will be lost.",
      confirmLabel: "Discard and switch",
    });

    expect(ctx.title.textContent).toBe("Switch to Bookshop?");
    expect(ctx.message.textContent).toBe("Table and data changes will be lost.");
    expect(ctx.okButton.textContent).toBe("Discard and switch");
    expect(ctx.overlay.classList.contains("on")).toBe(true);
    expect(ctx.document.activeElement).toBe(ctx.cancelButton);
    expect(ctx.dialog.isOpen()).toBe(true);

    ctx.okButton.dispatch("click");
    await expect(result).resolves.toBe(true);
    expect(ctx.overlay.classList.contains("on")).toBe(false);
    expect(ctx.dialog.isOpen()).toBe(false);
  });

  it("cancels from the Cancel button and restores focus to the opener", async () => {
    const ctx = setup();
    const opener = ctx.document.createElement();
    opener.focus();

    const result = ctx.dialog.ask({ title: "Switch?", message: "Work", confirmLabel: "Go" });
    expect(ctx.document.activeElement).toBe(ctx.cancelButton);

    ctx.cancelButton.dispatch("click");
    await expect(result).resolves.toBe(false);
    expect(ctx.document.activeElement).toBe(opener);
  });

  it("traps Tab between Cancel and the confirm button", async () => {
    const ctx = setup();
    const result = ctx.dialog.ask({ title: "Switch?", message: "Work", confirmLabel: "Go" });

    ctx.okButton.focus();
    expect(ctx.document.dispatchKey("Tab").defaultPrevented).toBe(true);
    expect(ctx.document.activeElement).toBe(ctx.cancelButton);

    expect(ctx.document.dispatchKey("Tab", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(ctx.document.activeElement).toBe(ctx.okButton);

    ctx.document.activeElement = null;
    expect(ctx.document.dispatchKey("Tab").defaultPrevented).toBe(true);
    expect(ctx.document.activeElement).toBe(ctx.cancelButton);

    ctx.cancelButton.dispatch("click");
    await result;
  });

  it("cancels on Escape and stops propagation so an underlying modal stays open", async () => {
    const ctx = setup();
    const underlying = vi.fn();
    ctx.document.addEventListener("keydown", underlying);

    const result = ctx.dialog.ask({ title: "Switch?", message: "Work", confirmLabel: "Go" });
    const event = ctx.document.dispatchKey("Escape");

    expect(event.defaultPrevented).toBe(true);
    expect(event.propagationStopped).toBe(true);
    expect(underlying).not.toHaveBeenCalled();
    await expect(result).resolves.toBe(false);
  });

  it("cancels on a backdrop click but ignores clicks inside the dialog", async () => {
    const ctx = setup();
    const result = ctx.dialog.ask({ title: "Switch?", message: "Work", confirmLabel: "Go" });

    ctx.overlay.dispatch("click", { target: ctx.okButton });
    expect(ctx.dialog.isOpen()).toBe(true);

    ctx.overlay.dispatch("click", { target: ctx.overlay });
    await expect(result).resolves.toBe(false);
    expect(ctx.dialog.isOpen()).toBe(false);
  });

  it("removes its listeners on dispose and resolves an open ask as cancelled", async () => {
    const ctx = setup();
    const result = ctx.dialog.ask({ title: "Switch?", message: "Work", confirmLabel: "Go" });

    ctx.dialog.dispose();

    await expect(result).resolves.toBe(false);
    expect(ctx.document.listenerCount("keydown")).toBe(0);
    expect(ctx.overlay.listenerCount("click")).toBe(0);
    expect(ctx.cancelButton.listenerCount("click")).toBe(0);
    expect(ctx.okButton.listenerCount("click")).toBe(0);
  });
});
