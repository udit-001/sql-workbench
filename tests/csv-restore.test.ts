import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildImportScript, parseCsv } from "../src/bench-kit/csv";
import { hasImportNameConflict, restoreCsvImports } from "../src/bench-kit/csv-restore";
import type { ImportedTable } from "../src/bench-kit/csv-store";
import type { Engine, SqlValue } from "../src/bench-kit/engine";
import { errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";

const sqlite = await sqlite3InitModule();
let db: InstanceType<typeof sqlite.oo1.DB>;

function toSqlValue(cell: unknown): SqlValue {
  if (cell instanceof ArrayBuffer) return new Uint8Array(cell);
  if (ArrayBuffer.isView(cell)) return new Uint8Array(cell.buffer, cell.byteOffset, cell.byteLength);
  return cell as SqlValue;
}

const engine: Engine = {
  async run(sql) {
    try {
      const columns: string[] = [];
      const rows = db.exec({ sql, rowMode: "array", columnNames: columns, returnValue: "resultRows" });
      return okOutcome({ columns, rows: rows.map((row) => row.map(toSqlValue)) });
    } catch (error) {
      return errorOutcome((error as Error).message);
    }
  },
  check(sql) {
    return engine.run(sql);
  },
};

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

function saved(name: string, title: string): ImportedTable {
  return { name, filename: `${name}.csv`, csvText: `title\n${title}`, delimiter: ",", hasHeader: true, rows: 1, importedAt: 0 };
}

describe("restoring saved CSVs after seeding", () => {
  beforeEach(() => { db = new sqlite.oo1.DB(":memory:", "c"); });
  afterEach(() => db.close());

  it("preserves sample data, skips case-insensitive conflicts, and restores other imports", async () => {
    const books = saved("books", "Saved CSV book");
    const notes = saved("notes", "My note");
    const records = [books, notes];
    db.exec("CREATE TABLE Books (title); INSERT INTO Books VALUES ('Sample book');");

    const result = await restoreCsvImports(engine, records, builder);
    expect(result.conflicts).toEqual(["books"]);
    expect(result.failures).toEqual([]);
    expect(result.restored).toEqual(new Map([["notes", notes]]));
    expect(await engine.run("SELECT title FROM books")).toMatchObject({
      statements: [{ rows: [["Sample book"]] }],
    });
    expect(await engine.run("SELECT title FROM notes")).toMatchObject({
      statements: [{ rows: [["My note"]] }],
    });

    db.exec("DROP TABLE books; DROP TABLE notes;");
    const retry = await restoreCsvImports(engine, records, builder);
    expect(retry.restored.get("books")).toEqual(books);
    expect(await engine.run("SELECT title FROM books")).toMatchObject({
      statements: [{ rows: [["Saved CSV book"]] }],
    });
  });

  it("detects views and indexes without ignoring valid names beginning with sqlite", async () => {
    db.exec("CREATE TABLE sqlitex (id); CREATE VIEW reports AS SELECT id FROM sqlitex; CREATE INDEX by_id ON sqlitex (id);");
    for (const name of ["SQLITEX", "reports", "by_id"]) expect(await hasImportNameConflict(engine, name)).toBe(true);
    expect(await hasImportNameConflict(engine, "missing")).toBe(false);
  });

  it("blocks a direct import of customer over the sample Customer table", async () => {
    db.exec("CREATE TABLE Customer (CustomerId INTEGER); INSERT INTO Customer VALUES (7);");
    expect(await hasImportNameConflict(engine, "customer")).toBe(true);
  });

  it("skips a saved customer import during replay without dropping sample Customer", async () => {
    db.exec("CREATE TABLE Customer (CustomerId INTEGER); INSERT INTO Customer VALUES (7);");
    const result = await restoreCsvImports(engine, [saved("customer", "CSV customer")], builder);
    expect(result.conflicts).toEqual(["customer"]);
    expect(result.failures).toEqual([]);
    expect(result.restored.size).toBe(0);
    expect(await engine.run("SELECT CustomerId FROM Customer")).toMatchObject({
      statements: [{ rows: [[7]] }],
    });
  });
});
