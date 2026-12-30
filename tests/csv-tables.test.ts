import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildImportScript, parseCsv } from "../src/bench-kit/csv";
import { listImportedTables, saveImportedTable, type ImportedTable } from "../src/bench-kit/csv-store";
import { createCsvTables, CsvImportEngineFailure } from "../src/bench-kit/csv-tables";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import { WorkerRpcError } from "../src/bench-kit/wasm/worker-rpc";

const builder = {
  async buildScript(
    name: string,
    text: string,
    options: { delimiter: string; hasHeader: boolean },
    replace: boolean,
  ): Promise<string> {
    return buildImportScript(name, parseCsv(text, options), { replace });
  },
};

function selection(tableName: string, csvText = "id,name\n1,Ada") {
  return {
    tableName,
    csvText,
    delimiter: ",",
    hasHeader: true,
    rows: 1,
  };
}

function saved(name: string): ImportedTable {
  return {
    name,
    filename: `${name}.csv`,
    csvText: "id,name\n1,Ada",
    delimiter: ",",
    hasHeader: true,
    rows: 1,
    importedAt: 0,
  };
}

function setup(handler: ConstructorParameters<typeof FakeEngine>[0], dead = false) {
  const namespace = `csv-tables-${Math.random().toString(36).slice(2)}`;
  const events: unknown[] = [];
  const recordEvent = vi.fn(async (event: unknown) => {
    events.push(event);
  });
  const refreshSchema = vi.fn(async () => {});
  const engine = Object.assign(new FakeEngine(handler), { dead });
  const tables = createCsvTables({
    engine,
    csv: builder,
    namespace,
    recordEvent,
    refreshSchema,
  });
  return { tables, engine, namespace, recordEvent, refreshSchema, events };
}

function conflictHandler(conflicts: string[]) {
  return (sql: string) => {
    if (sql.includes("main.sqlite_schema")) {
      const conflict = conflicts.some((name) => sql.includes(`'${name}'`));
      return okOutcome({ columns: ["1"], rows: conflict ? [[1]] : [] });
    }
    return okOutcome({ columns: [], rows: [] });
  };
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CsvTables", () => {
  it("rejects a new table whose name is already in use without touching storage", async () => {
    const ctx = setup(conflictHandler(["people"]));
    await expect(ctx.tables.importTable("people.csv", selection("people"))).rejects.toThrow(
      '"people" is already in use — pick another table name.',
    );
    expect(ctx.recordEvent).not.toHaveBeenCalled();
    expect(ctx.refreshSchema).not.toHaveBeenCalled();
    expect(await listImportedTables(ctx.namespace)).toEqual([]);
  });

  it("imports a new table, records its event, refreshes the schema, and replaces it on re-import", async () => {
    const ctx = setup(conflictHandler([]));

    const first = await ctx.tables.importTable("people.csv", selection("people"));
    expect(first).toMatchObject({ name: "people", filename: "people.csv", rows: 1 });
    expect(ctx.tables.find("PEOPLE")).toEqual(first);
    expect(ctx.events).toEqual([
      expect.objectContaining({ type: "csv-import", name: "people", rows: 1 }),
    ]);
    expect(ctx.refreshSchema).toHaveBeenCalledOnce();
    expect(await listImportedTables(ctx.namespace)).toEqual([first]);

    await ctx.tables.importTable("people-2.csv", selection("people", "id,name\n2,Lin"));
    const script = ctx.engine.runCalls.at(-1) ?? "";
    expect(script).toContain('DROP TABLE IF EXISTS "people";');
    expect(ctx.recordEvent).toHaveBeenCalledTimes(2);
    expect(ctx.refreshSchema).toHaveBeenCalledTimes(2);
    expect(ctx.tables.find("people")).toMatchObject({ filename: "people-2.csv" });
    expect(await listImportedTables(ctx.namespace)).toHaveLength(1);
  });

  it("surfaces engine errors verbatim and wraps engine crashes with recovery guidance", async () => {
    const failed = setup(() => errorOutcome("syntax error"));
    await expect(failed.tables.importTable("bad.csv", selection("bad"))).rejects.toThrow(
      "syntax error",
    );

    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const syncCrash = setup((sql) => {
      if (sql.includes("main.sqlite_schema")) return okOutcome({ columns: [], rows: [] });
      throw new Error("worker stalled");
    });
    let caught: unknown;
    try {
      await syncCrash.tables.importTable("bad.csv", selection("bad"));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(CsvImportEngineFailure);
    expect((caught as CsvImportEngineFailure).recoverable).toBe(false);
    expect(errorLog).toHaveBeenCalledOnce();

    const dead = setup((sql) => {
      if (sql.includes("main.sqlite_schema")) return okOutcome({ columns: [], rows: [] });
      return Promise.reject(new WorkerRpcError("dead"));
    }, true);
    await expect(dead.tables.importTable("bad.csv", selection("bad"))).rejects.toMatchObject({
      cause: expect.any(WorkerRpcError),
      recoverable: true,
    });
  });

  it("replays saved tables, skips conflicts, and reports restore notices", async () => {
    const ctx = setup(conflictHandler(["customer"]));
    const notes = saved("notes");
    await saveImportedTable(notes, ctx.namespace);
    await saveImportedTable(saved("customer"), ctx.namespace);

    await ctx.tables.replay();

    expect(ctx.tables.find("notes")).toEqual(notes);
    expect(ctx.tables.find("customer")).toBeUndefined();
    expect(ctx.tables.notice()).toBe(
      "Skipped saved CSVs with names in use: customer (still saved)",
    );
  });

  it("reports failed restores in the notice and logs each failure", async () => {
    const ctx = setup((sql) => {
      if (sql.includes("main.sqlite_schema")) return okOutcome({ columns: [], rows: [] });
      if (sql.includes('"broken"')) return errorOutcome("disk full");
      return okOutcome({ columns: [], rows: [] });
    });
    await saveImportedTable(saved("broken"), ctx.namespace);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await ctx.tables.replay();

    expect(ctx.tables.find("broken")).toBeUndefined();
    expect(ctx.tables.notice()).toBe("Could not restore: broken — see console");
    expect(errorLog).toHaveBeenCalledWith(
      '[sql-workbench] could not restore imported table "broken": disk full',
    );
  });

  it("removes a live table, drops it, deletes storage, and schedules a schema refresh", async () => {
    const ctx = setup(conflictHandler([]));
    expect(await ctx.tables.remove("missing")).toEqual({ status: "missing" });

    await ctx.tables.importTable("people.csv", selection("people"));
    ctx.recordEvent.mockClear();
    ctx.refreshSchema.mockClear();

    expect(await ctx.tables.remove("people")).toEqual({ status: "removed" });
    expect(ctx.engine.runCalls.at(-1)).toBe('DROP TABLE IF EXISTS "people";');
    expect(ctx.tables.find("people")).toBeUndefined();
    expect(await listImportedTables(ctx.namespace)).toEqual([]);
    expect(ctx.refreshSchema).toHaveBeenCalledOnce();
    expect(ctx.events.at(-1)).toMatchObject({ type: "csv-import-removed", name: "people" });
  });

  it("reports a failed drop and leaves the registry intact", async () => {
    const ctx = setup((sql) => {
      if (sql.includes("main.sqlite_schema")) return okOutcome({ columns: [], rows: [] });
      if (sql.startsWith("DROP TABLE")) return errorOutcome("database is locked");
      return okOutcome({ columns: [], rows: [] });
    });
    await ctx.tables.importTable("people.csv", selection("people"));
    ctx.recordEvent.mockClear();
    ctx.refreshSchema.mockClear();

    expect(await ctx.tables.remove("people")).toEqual({
      status: "failed",
      tableName: "people",
      message: "database is locked",
    });
    expect(ctx.tables.find("people")).toBeDefined();
    expect(ctx.refreshSchema).not.toHaveBeenCalled();
    expect(ctx.recordEvent).not.toHaveBeenCalled();
  });
});
