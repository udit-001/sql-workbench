import { describe, expect, it, vi } from "vitest";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import type { Outcome } from "../src/bench-kit/engine";
import type { ImportedTable } from "../src/bench-kit/csv-store";
import {
  createSchemaSession,
  type SchemaRenderer,
  type SchemaSessionOptions,
} from "../src/bench-kit/schema-session";
import { deferred, flush } from "./import-dom";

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

function setup(
  engine: FakeEngine,
  overrides: Partial<Omit<SchemaSessionOptions, "engine" | "renderer">> = {},
) {
  const rendered: Array<{ tables: Array<{ name: string; yours?: boolean; yoursTitle?: string }>; title: string }> = [];
  const renderer: SchemaRenderer = {
    renderSchema: vi.fn((tables, title) => {
      rendered.push({ tables, title });
    }),
    renderDiagram: vi.fn(),
  };
  let title = "Old";
  const session = createSchemaSession({
    engine,
    renderer,
    findImport: () => undefined,
    getDatasetTitle: () => title,
    isDiagramView: () => false,
    ...overrides,
  });
  return {
    session,
    renderer,
    rendered,
    setTitle: (next: string) => {
      title = next;
    },
  };
}

describe("SchemaSession", () => {
  it("coalesces overlapping refreshes and resolves both callers after the trailing render", async () => {
    const firstQuery = deferred<Outcome>();
    const secondQuery = deferred<Outcome>();
    const engine = schemaEngine((call) => (call === 1 ? firstQuery.promise : secondQuery.promise));
    const ctx = setup(engine);

    const first = ctx.session.refresh();
    const second = ctx.session.refresh();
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

    expect(ctx.renderer.renderSchema).toHaveBeenCalledTimes(2);
    expect(ctx.rendered.at(-1)).toMatchObject({ title: "New" });
    expect(ctx.rendered.at(-1)?.tables.map((table) => table.name)).toEqual(["new_table"]);
    expect(ctx.session.context()).toEqual({ tables: ["new_table"], columns: ["id"] });
  });

  it("rejects the caller and logs when the schema load fails", async () => {
    const engine = schemaEngine(() => errorOutcome("boom"));
    const ctx = setup(engine);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(ctx.session.refresh()).rejects.toThrow("boom");
    expect(errorSpy).toHaveBeenCalledOnce();
    errorSpy.mockRestore();
  });

  it("pairs the rendered title with the schema snapshot it loads", async () => {
    const query = deferred<Outcome>();
    const engine = schemaEngine(() => query.promise);
    const ctx = setup(engine);
    const pending = ctx.session.refresh();
    ctx.setTitle("New");
    query.resolve(tableNames("old_table"));
    await pending;
    expect(ctx.rendered[0]).toMatchObject({ title: "Old" });
  });

  it("marks imported tables and reports count changes once per change", async () => {
    const engine = schemaEngine(() => tableNames("books"));
    const record: ImportedTable = {
      name: "books",
      filename: "books.csv",
      csvText: "",
      delimiter: ",",
      hasHeader: true,
      rows: 1,
      importedAt: 0,
    };
    const onStateChange = vi.fn();
    const ctx = setup(engine, {
      findImport: (name) => (name === "books" ? record : undefined),
      onStateChange,
    });

    await ctx.session.refresh();
    expect(onStateChange).toHaveBeenCalledWith({ tableCount: 1 });
    expect(ctx.session.tableCount).toBe(1);
    expect(ctx.rendered[0]?.tables[0]).toMatchObject({
      name: "books",
      yours: true,
      yoursTitle: "books.csv · saved in this browser",
    });

    await ctx.session.refresh();
    expect(onStateChange).toHaveBeenCalledTimes(1);
  });

  it("reports the initial empty workspace once", async () => {
    const engine = schemaEngine(() => tableNames());
    const onStateChange = vi.fn();
    const ctx = setup(engine, { onStateChange });

    await ctx.session.refresh();
    await ctx.session.refresh();

    expect(onStateChange).toHaveBeenCalledOnce();
    expect(onStateChange).toHaveBeenCalledWith({ tableCount: 0 });
    expect(ctx.session.tableCount).toBe(0);
  });

  it("renders the diagram only when activated and again after a schema change", async () => {
    const engine = schemaEngine(() => tableNames("books"));
    const ctx = setup(engine);

    await ctx.session.refresh();
    expect(ctx.renderer.renderDiagram).not.toHaveBeenCalled();

    ctx.session.activateDiagram();
    await flush();
    expect(ctx.renderer.renderDiagram).toHaveBeenCalledOnce();

    ctx.session.activateDiagram();
    expect(ctx.renderer.renderDiagram).toHaveBeenCalledOnce();

    await ctx.session.refresh();
    ctx.session.activateDiagram();
    await flush();
    expect(ctx.renderer.renderDiagram).toHaveBeenCalledTimes(2);
  });

  it("renders the diagram during refresh when the diagram view is visible", async () => {
    const engine = schemaEngine(() => tableNames("books"));
    const ctx = setup(engine, { isDiagramView: () => true });
    await ctx.session.refresh();
    expect(ctx.renderer.renderDiagram).toHaveBeenCalledOnce();
  });
});
