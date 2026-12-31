import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeElement, deferred } from "./import-dom";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import type { Outcome } from "../src/bench-kit/engine";
import type { SchemaTable } from "../src/bench-kit/schema";
import { createSchemaView } from "../src/ui/schema-view";

const previousDocument = (globalThis as { document?: unknown }).document;

beforeEach(() => {
  (globalThis as { document: unknown }).document = new FakeDocument();
});

afterEach(() => {
  if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = previousDocument;
});

function containsText(element: unknown, text: string): boolean {
  const el = element as FakeElement;
  if (el.textContent.includes(text)) return true;
  return el.children.some((child) => containsText(child, text));
}

function findByClass(element: unknown, className: string): FakeElement | null {
  const el = element as FakeElement;
  if (el.className.split(/\s+/).includes(className)) return el;
  for (const child of el.children) {
    const found = child instanceof FakeElement ? findByClass(child, className) : null;
    if (found) return found;
  }
  return null;
}

function schemaEngine(nameQuery: (call: number) => Outcome | Promise<Outcome>): FakeEngine {
  let nameCalls = 0;
  return new FakeEngine((sql) => {
    if (sql.includes("sqlite_master")) return nameQuery(++nameCalls);
    if (sql.startsWith("PRAGMA table_info")) {
      return okOutcome({
        columns: ["cid", "name", "type", "notnull", "dflt_value", "pk"],
        rows: [[0, "id", "INTEGER", 0, null, 1]],
      });
    }
    if (sql.startsWith("SELECT COUNT(*)")) {
      return okOutcome({ columns: ["COUNT(*)"], rows: [[1]] });
    }
    return okOutcome({ columns: [], rows: [] });
  });
}

function tableNames(...names: string[]): Outcome {
  return okOutcome({ columns: ["name"], rows: names.map((name) => [name]) });
}

function setup(engine: FakeEngine, previewTable: (table: SchemaTable) => void = () => {}) {
  const doc = (globalThis as unknown as { document: FakeDocument }).document;
  const schemaPanelContainer = doc.createElement();
  const diagramContainer = doc.createElement();
  let title = "Old";
  const onStateChange = vi.fn();
  const view = createSchemaView({
    engine,
    schemaPanelContainer: schemaPanelContainer as unknown as HTMLElement,
    diagramContainer: diagramContainer as unknown as HTMLElement,
    insertIdentifier: () => {},
    previewTable,
    findImport: () => undefined,
    removeImport: () => {},
    getDatasetTitle: () => title,
    isDiagramView: () => false,
    onStateChange,
  });
  return {
    view,
    schemaPanelContainer,
    onStateChange,
    setTitle: (next: string) => {
      title = next;
    },
  };
}

describe("SchemaView refresh", () => {
  it("coalesces overlapping refreshes and resolves callers after the trailing render", async () => {
    const firstQuery = deferred<Outcome>();
    const secondQuery = deferred<Outcome>();
    const engine = schemaEngine((call) => (call === 1 ? firstQuery.promise : secondQuery.promise));
    const ctx = setup(engine);

    const first = ctx.view.refresh();
    const second = ctx.view.refresh();

    expect(engine.runCalls.filter((sql) => sql.includes("sqlite_master"))).toHaveLength(1);

    ctx.setTitle("New");
    firstQuery.resolve(tableNames("old_table"));
    await Promise.resolve();
    await Promise.resolve();
    let secondResolved = false;
    void second.then(() => {
      secondResolved = true;
    });
    await Promise.resolve();
    expect(secondResolved).toBe(false);

    secondQuery.resolve(tableNames("new_table"));
    await Promise.all([first, second]);

    expect(containsText(ctx.schemaPanelContainer, "New")).toBe(true);
    expect(containsText(ctx.schemaPanelContainer, "new_table")).toBe(true);
    expect(containsText(ctx.schemaPanelContainer, "old_table")).toBe(false);
    expect(ctx.view.context().tables).toEqual(["new_table"]);
    expect(ctx.onStateChange).toHaveBeenCalledWith({ tableCount: 1 });
  });

  it("rejects the caller when the schema load fails", async () => {
    const engine = schemaEngine(() => errorOutcome("boom"));
    const ctx = setup(engine);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(ctx.view.refresh()).rejects.toThrow("boom");
    expect(errorSpy).toHaveBeenCalledOnce();
    errorSpy.mockRestore();
  });

  it("pairs the rendered title with the schema snapshot it loads", async () => {
    const query = deferred<Outcome>();
    const engine = schemaEngine(() => query.promise);
    const ctx = setup(engine);
    const pending = ctx.view.refresh();
    ctx.setTitle("New");
    query.resolve(tableNames("old_table"));
    await pending;
    expect(containsText(ctx.schemaPanelContainer, "Old")).toBe(true);
    expect(containsText(ctx.schemaPanelContainer, "New")).toBe(false);
  });

  it("passes the previewed table from the panel button to the host", async () => {
    const previewed: SchemaTable[] = [];
    const engine = schemaEngine(() => tableNames("orders"));
    const ctx = setup(engine, (next) => previewed.push(next));
    await ctx.view.refresh();

    const button = findByClass(ctx.schemaPanelContainer, "tbl-view");
    expect(button).not.toBeNull();
    button!.click();

    expect(previewed).toEqual([
      {
        name: "orders",
        rowCount: 1,
        columns: [{ name: "id", type: "INTEGER", pk: true }],
      },
    ]);
  });

  it("exposes no raw bypass next to the serialized refresh", () => {
    const engine = schemaEngine(() => tableNames());
    const ctx = setup(engine);
    expect("queueRefresh" in ctx.view).toBe(false);
  });
});
