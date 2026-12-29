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
  parentElement: FakeElement | null = null;
  scrollHeight = 0;
  textContent = "";
  title = "";
  type = "";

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
  };
});

afterEach(() => {
  if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = previousDocument;
});

function table(name: string): SchemaTable {
  return { name, rowCount: 1, columns: [{ name: "id", type: "INTEGER" }] };
}

function blocks(container: FakeElement): FakeElement[] {
  return container.children.filter((child) => child.className.split(/\s+/).includes("tbl"));
}

function blockNamed(container: FakeElement, name: string): FakeElement {
  const block = blocks(container).find((candidate) =>
    candidate.children.some((child) =>
      child.children.some((grandchild) => grandchild.textContent === name),
    ),
  );
  if (!block) throw new Error(`no block for ${name}`);
  return block;
}

function header(block: FakeElement): FakeElement {
  return block.children[0]!;
}

function setupPanel(): { container: FakeElement; panel: SchemaPanel } {
  const container = new FakeElement();
  const panel = new SchemaPanel(container as unknown as HTMLElement, () => {});
  return { container, panel };
}

describe("SchemaPanel collapse state", () => {
  it("keeps a collapsed table collapsed after rendering the same tables", () => {
    const { container, panel } = setupPanel();
    panel.render([table("orders"), table("users")], "Sample");

    const orders = blockNamed(container, "orders");
    expect(orders.classList.contains("open")).toBe(true);
    header(orders).click();
    expect(orders.classList.contains("open")).toBe(false);

    panel.render([table("orders"), table("users")], "Sample");

    expect(blockNamed(container, "orders").classList.contains("open")).toBe(false);
    expect(blockNamed(container, "users").classList.contains("open")).toBe(true);
  });

  it("matches collapsed names case-insensitively and reopens on toggle", () => {
    const { container, panel } = setupPanel();
    panel.render([table("Orders")], "Sample");
    header(blockNamed(container, "Orders")).click();

    panel.render([table("orders")], "Sample");
    const orders = blockNamed(container, "orders");
    expect(orders.classList.contains("open")).toBe(false);

    header(orders).click();
    expect(orders.classList.contains("open")).toBe(true);
  });

  it("drops collapsed names for tables that no longer exist", () => {
    const { container, panel } = setupPanel();
    panel.render([table("orders")], "Sample");
    header(blockNamed(container, "orders")).click();

    panel.render([], "Sample");
    panel.render([table("orders")], "Sample");

    expect(blockNamed(container, "orders").classList.contains("open")).toBe(true);
  });
});
