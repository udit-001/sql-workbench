import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SchemaTable } from "../src/bench-kit/schema";
import { SchemaPanel } from "../src/ui/schema-panel";

type Listener = (event?: unknown) => void;

class FakeElement {
  private classNameValue = "";
  readonly classList = {
    names: new Set<string>(),
    add: (...names: string[]) => {
      for (const name of names) this.classList.names.add(name);
    },
    remove: (...names: string[]) => {
      for (const name of names) this.classList.names.delete(name);
    },
    contains: (name: string) => this.classList.names.has(name),
    toggle: (name: string) => {
      if (this.classList.names.has(name)) {
        this.classList.names.delete(name);
        return false;
      }
      this.classList.names.add(name);
      return true;
    },
  };
  readonly style = {
    setProperty: (_name: string, _value: string) => {},
  };
  readonly children: FakeElement[] = [];
  readonly listeners = new Map<string, Listener[]>();
  readonly attrs = new Map<string, string>();
  parentElement: FakeElement | null = null;
  scrollHeight = 0;
  textContent = "";
  title = "";
  type = "";

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  focus(): void {
    const doc = (globalThis as { document?: { activeElement?: FakeElement | null } }).document;
    if (doc) doc.activeElement = this;
  }

  get className(): string {
    return this.classNameValue;
  }

  set className(value: string) {
    this.classNameValue = value;
    this.classList.names.clear();
    for (const name of value.split(/\s+/).filter(Boolean)) this.classList.names.add(name);
  }

  addEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  click(): void {
    for (const listener of this.listeners.get("click") ?? []) {
      listener({ stopPropagation() {} });
    }
  }

  dispatch(type: string, event: Record<string, unknown> = {}): void {
    const payload = {
      preventDefault() {},
      stopPropagation() {},
      ...event,
    };
    let node: FakeElement | null = this;
    while (node) {
      for (const listener of node.listeners.get(type) ?? []) listener(payload);
      node = node.parentElement;
    }
  }

  append(...children: FakeElement[]): void {
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
  }

  replaceChildren(...children: FakeElement[]): void {
    this.children.splice(0, this.children.length);
    this.append(...children);
  }
}

const previousDocument = (globalThis as { document?: unknown }).document;

beforeEach(() => {
  (globalThis as { document: unknown }).document = {
    createElement: () => new FakeElement(),
    addEventListener: () => {},
    removeEventListener: () => {},
    activeElement: null,
  };
});

afterEach(() => {
  if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = previousDocument;
});

function table(name: string, yours = false): SchemaTable {
  return {
    name,
    rowCount: 1,
    columns: [{ name: "id", type: "INTEGER" }],
    ...(yours ? { yours: true } : {}),
  };
}

function containsText(element: FakeElement, text: string): boolean {
  if (element.textContent === text) return true;
  return element.children.some((child) => containsText(child, text));
}

function blocks(container: FakeElement): FakeElement[] {
  return container.children.filter((child) => child.className.split(/\s+/).includes("tbl"));
}

function blockNamed(container: FakeElement, name: string): FakeElement {
  const block = blocks(container).find((candidate) => containsText(candidate, name));
  if (!block) throw new Error(`no block for ${name}`);
  return block;
}

function header(block: FakeElement): FakeElement {
  return block.children[0]!;
}

function toggle(block: FakeElement): FakeElement {
  return header(block).children.find((child) => child.className === "tbl-toggle")!;
}

function removeButton(block: FakeElement): FakeElement {
  return header(block).children.find((child) => child.className === "col-del")!;
}

function confirmRow(block: FakeElement): FakeElement | undefined {
  return block.children.find((child) => child.className === "tbl-confirm");
}

function activeElement(): FakeElement | null {
  return (
    (globalThis as { document?: { activeElement?: FakeElement | null } }).document
      ?.activeElement ?? null
  );
}

function confirmButton(block: FakeElement): FakeElement {
  return confirmRow(block)!.children.find((child) => child.className === "confirm-remove")!;
}

function setupPanel(onRemove?: (name: string) => void | Promise<void>): {
  container: FakeElement;
  panel: SchemaPanel;
} {
  const container = new FakeElement();
  const panel = new SchemaPanel(container as unknown as HTMLElement, () => {}, onRemove);
  return { container, panel };
}

describe("SchemaPanel collapse state", () => {
  it("keeps a collapsed table collapsed after rendering the same tables", () => {
    const { container, panel } = setupPanel();
    panel.render([table("orders"), table("users")], "Sample");

    const orders = blockNamed(container, "orders");
    expect(orders.classList.contains("open")).toBe(true);
    toggle(orders).click();
    expect(orders.classList.contains("open")).toBe(false);

    panel.render([table("orders"), table("users")], "Sample");

    expect(blockNamed(container, "orders").classList.contains("open")).toBe(false);
    expect(blockNamed(container, "users").classList.contains("open")).toBe(true);
  });

  it("matches collapsed names case-insensitively and reopens on toggle", () => {
    const { container, panel } = setupPanel();
    panel.render([table("Orders")], "Sample");
    toggle(blockNamed(container, "Orders")).click();

    panel.render([table("orders")], "Sample");
    const orders = blockNamed(container, "orders");
    expect(orders.classList.contains("open")).toBe(false);

    toggle(orders).click();
    expect(orders.classList.contains("open")).toBe(true);
  });

  it("drops collapsed names for tables that no longer exist", () => {
    const { container, panel } = setupPanel();
    panel.render([table("orders")], "Sample");
    toggle(blockNamed(container, "orders")).click();

    panel.render([], "Sample");
    panel.render([table("orders")], "Sample");

    expect(blockNamed(container, "orders").classList.contains("open")).toBe(true);
  });
});

describe("SchemaPanel remove-imported-table control", () => {
  it("renders the remove control as its own button beside the table toggle", () => {
    const { container, panel } = setupPanel();
    panel.render([table("orders", true)], "Sample");

    const block = blockNamed(container, "orders");
    const remove = removeButton(block);
    expect(remove.type).toBe("button");
    expect(remove.attrs.get("aria-label")).toBe("Remove table orders");
    expect(toggle(block).children.some((child) => child.className === "col-del")).toBe(false);
  });

  it("shows an inline confirm and removes only after Remove is clicked", () => {
    const removed: string[] = [];
    const { container, panel } = setupPanel((name) => { removed.push(name); });
    panel.render([table("orders", true)], "Sample");

    removeButton(blockNamed(container, "orders")).click();

    expect(removed).toEqual([]);
    const block = blockNamed(container, "orders");
    const confirm = confirmRow(block)!;
    expect(confirm.children[0]?.textContent).toBe("Remove orders and its saved CSV?");
    const buttons = confirm.children.filter((child) => child.className.startsWith("confirm-"));
    expect(buttons.map((button) => button.textContent)).toEqual(["Remove", "Cancel"]);
    expect(block.classList.contains("open")).toBe(true);
    const cancel = buttons[1]!;
    expect(activeElement()).toBe(cancel);

    buttons[0]!.click();
    expect(removed).toEqual(["orders"]);
    expect(blocks(container)).toEqual([]);
  });

  it("moves focus to the next table's toggle after confirming Remove", () => {
    const removed: string[] = [];
    const { container, panel } = setupPanel((name) => {
      removed.push(name);
    });
    panel.render([table("orders", true), table("users"), table("items")], "Sample");
    removeButton(blockNamed(container, "orders")).click();

    confirmButton(blockNamed(container, "orders")).click();

    expect(removed).toEqual(["orders"]);
    expect(activeElement()).toBe(toggle(blockNamed(container, "users")));
  });

  it("moves focus to the previous table's toggle when the last table is removed", () => {
    const removed: string[] = [];
    const { container, panel } = setupPanel((name) => {
      removed.push(name);
    });
    panel.render([table("orders"), table("users", true)], "Sample");
    removeButton(blockNamed(container, "users")).click();

    confirmButton(blockNamed(container, "users")).click();

    expect(removed).toEqual(["users"]);
    expect(activeElement()).toBe(toggle(blockNamed(container, "orders")));
  });

  it("moves focus to the panel label when no tables remain", () => {
    const removed: string[] = [];
    const { container, panel } = setupPanel((name) => {
      removed.push(name);
    });
    panel.render([table("orders", true)], "Sample");
    removeButton(blockNamed(container, "orders")).click();

    confirmButton(blockNamed(container, "orders")).click();

    expect(removed).toEqual(["orders"]);
    const label = container.children.find((child) => child.className === "ds-label")!;
    expect(label.attrs.get("tabindex")).toBe("-1");
    expect(activeElement()).toBe(label);
  });

  it("keeps focus on the next toggle when the caller refreshes tables asynchronously", async () => {
    let resolveRemoval: () => void = () => {};
    const { container, panel } = setupPanel(
      () =>
        new Promise<void>((resolve) => {
          resolveRemoval = resolve;
        }),
    );
    panel.render([table("orders", true), table("users")], "Sample");
    removeButton(blockNamed(container, "orders")).click();
    confirmButton(blockNamed(container, "orders")).click();

    panel.render([table("users")], "Sample");
    expect(activeElement()).toBe(toggle(blockNamed(container, "users")));

    resolveRemoval();
    await Promise.resolve();
    expect(activeElement()).toBe(toggle(blockNamed(container, "users")));
  });

  it("cancels the inline confirm on Cancel without removing", () => {
    const removed: string[] = [];
    const { container, panel } = setupPanel((name) => { removed.push(name); });
    panel.render([table("orders", true)], "Sample");
    removeButton(blockNamed(container, "orders")).click();

    const cancel = confirmRow(blockNamed(container, "orders"))!.children.find(
      (child) => child.className === "confirm-cancel",
    )!;
    cancel.click();

    expect(removed).toEqual([]);
    expect(confirmRow(blockNamed(container, "orders"))).toBeUndefined();
  });

  it("cancels the inline confirm on Escape", () => {
    const removed: string[] = [];
    const { container, panel } = setupPanel((name) => { removed.push(name); });
    panel.render([table("orders", true)], "Sample");
    removeButton(blockNamed(container, "orders")).click();

    const cancel = confirmRow(blockNamed(container, "orders"))!.children.find(
      (child) => child.className === "confirm-cancel",
    )!;
    cancel.dispatch("keydown", { key: "Escape" });

    expect(removed).toEqual([]);
    expect(confirmRow(blockNamed(container, "orders"))).toBeUndefined();
  });
});

describe("SchemaPanel preview control", () => {
  function previewButton(block: FakeElement): FakeElement {
    return header(block).children.find((child) => child.className === "tbl-view")!;
  }

  it("calls the preview handler with the table without toggling its columns", () => {
    const previewed: SchemaTable[] = [];
    const container = new FakeElement();
    const panel = new SchemaPanel(
      container as unknown as HTMLElement,
      () => {},
      undefined,
      (next) => previewed.push(next),
    );
    const orders = table("orders");
    panel.render([orders], "Sample");

    const button = previewButton(blockNamed(container, "orders"));
    expect(button.type).toBe("button");
    expect(button.textContent).toBe("Preview");
    expect(button.attrs.get("aria-label")).toBe("Preview rows in table orders");

    button.click();

    expect(previewed).toEqual([orders]);
    expect(blockNamed(container, "orders").classList.contains("open")).toBe(true);
  });

  it("sits beside the remove control on imported tables", () => {
    const container = new FakeElement();
    const panel = new SchemaPanel(
      container as unknown as HTMLElement,
      () => {},
      () => {},
      () => {},
    );
    panel.render([table("orders", true)], "Sample");
    const headerClasses = header(blockNamed(container, "orders")).children.map(
      (child) => child.className,
    );

    expect(headerClasses).toEqual(["tbl-toggle", "tbl-view", "col-del"]);
  });
});
