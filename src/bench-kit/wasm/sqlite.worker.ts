/// <reference lib="webworker" />
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import {
  RESULT_ROW_CAP,
  type Outcome,
  type SqlValue,
  type StatementOutcome,
  type StatementSuccess,
} from "../engine";
import { matchExpectation, type Expectation } from "../verify";

/**
 * Dedicated worker owning the SQLite WASM instance (LEARN-193): memory
 * database, no OPFS/SAB, nothing here touches the DOM. Seed statements are
 * the single source of truth for database state — `load` recreates the
 * memory DB from scratch so the same input always yields the same database.
 */

type WorkerRequest =
  | { id: number; op: "load"; statements: string[] }
  | { id: number; op: "run"; sql: string; expect?: Expectation }
  | { id: number; op: "check"; sql: string; expect?: Expectation };

interface DbLike {
  pointer: number;
  exec(opts: {
    sql: string;
    rowMode: "array";
    columnNames?: string[];
    saveSql?: string[];
    callback?: (row: SqlValue[]) => void;
  }): unknown;
  close(): unknown;
}

type Sqlite3Static = {
  oo1: { DB: new (options: { filename: string; flags: string }) => DbLike };
  capi: {
    sqlite3_get_autocommit(db: number): number;
    sqlite3_complete(sql: string): 0 | 1;
  };
};
type Sqlite3Init = () => Promise<Sqlite3Static>;

// The module ships its own types; this structural view keeps the worker
// logic honest about exactly the API surface we rely on.
const initSqlite3 = sqlite3InitModule as unknown as Sqlite3Init;

let dbPromise: Promise<Sqlite3Static> | null = null;

function sqlite3(): Promise<Sqlite3Static> {
  // Init once; Emscripten module compilation is the expensive part.
  dbPromise ??= initSqlite3();
  return dbPromise;
}

let db: DbLike | null = null;

let seedStatements: string[] = [];

function newMemoryDb(sqlite3Static: Sqlite3Static): DbLike {
  return new sqlite3Static.oo1.DB({ filename: ":memory:", flags: "c" });
}

/** Publish the new database only after every seed statement succeeds. */
async function load(statements: string[]): Promise<void> {
  const sqlite3Static = await sqlite3();
  const next = seedDatabase(sqlite3Static, statements);
  db?.close();
  db = next;
  seedStatements = [...statements];
}

async function getDb(): Promise<DbLike> {
  const sqlite3Static = await sqlite3();
  db ??= newMemoryDb(sqlite3Static);
  return db;
}

function seedDatabase(sqlite3Static: Sqlite3Static, statements: string[]): DbLike {
  const database = newMemoryDb(sqlite3Static);
  try {
    for (const statement of statements) {
      database.exec({ sql: statement, rowMode: "array" });
    }
    return database;
  } catch (err) {
    database.close();
    throw err;
  }
}

function splitStatements(sqlite3Static: Sqlite3Static, sql: string): string[] {
  const statements: string[] = [];
  let start = 0;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] !== ";") continue;
    const candidate = sql.slice(start, i + 1);
    if (sqlite3Static.capi.sqlite3_complete(candidate)) {
      statements.push(candidate);
      start = i + 1;
    }
  }
  if (start < sql.length) statements.push(sql.slice(start));
  return statements;
}

async function executeOnDb(
  sqlite3Static: Sqlite3Static,
  database: DbLike,
  sql: string,
  expect?: Expectation,
): Promise<Outcome> {
  const wasAutocommit = sqlite3Static.capi.sqlite3_get_autocommit(database.pointer);
  const scriptStart = performance.now();
  const statements: StatementOutcome[] = [];
  let lastColumns: string[] | null = null;
  let lastFullRows: SqlValue[][] = [];

  for (const part of splitStatements(sqlite3Static, sql)) {
    const executed: string[] = [];
    const columns: string[] = [];
    const collected: SqlValue[][] = [];
    const fullRows: SqlValue[][] = [];
    let rowCount = 0;
    const statementStart = performance.now();
    try {
      database.exec({
        sql: part,
        rowMode: "array",
        columnNames: columns,
        saveSql: executed,
        callback: (row) => {
          if (expect) fullRows.push(row);
          if (rowCount < RESULT_ROW_CAP) collected.push(row);
          rowCount++;
        },
      });
    } catch (err) {
      const message = (err as Error)?.message ?? String(err);
      const ms = Math.max(1, Math.round(performance.now() - statementStart));
      statements.push({
        kind: "error",
        sql: (executed[0] ?? part).trim(),
        message,
        ms,
      });
      try {
        if (wasAutocommit && !sqlite3Static.capi.sqlite3_get_autocommit(database.pointer)) {
          database.exec({ sql: "ROLLBACK;", rowMode: "array" });
        }
      } catch (rollbackErr) {
        console.error("[sqlite-worker] rollback failed", rollbackErr);
      }
      const outcome: Outcome = {
        kind: "error",
        statements,
        ms: Math.max(1, Math.round(performance.now() - scriptStart)),
        message,
      };
      if (expect) outcome.match = matchExpectation(outcome, expect);
      return outcome;
    }
    if (executed.length === 0) continue;
    const statement: StatementSuccess = {
      kind: "ok",
      sql: (executed[0] ?? part).trim(),
      columns,
      rows: collected,
      rowCount,
      truncated: rowCount > RESULT_ROW_CAP,
      ms: Math.max(1, Math.round(performance.now() - statementStart)),
    };
    statements.push(statement);
    if (columns.length > 0) {
      lastColumns = columns;
      lastFullRows = fullRows;
    }
  }

  const outcome: Outcome = {
    kind: "ok",
    statements,
    ms: Math.max(1, Math.round(performance.now() - scriptStart)),
  };
  if (expect) {
    const graded: Outcome = {
      kind: "ok",
      ms: 0,
      statements: lastColumns
        ? [
            {
              kind: "ok",
              sql: "",
              columns: lastColumns,
              rows: lastFullRows,
              rowCount: lastFullRows.length,
              truncated: false,
              ms: 0,
            },
          ]
        : [],
    };
    outcome.match = matchExpectation(graded, expect);
  }
  return outcome;
}

async function run(sql: string, expect?: Expectation): Promise<Outcome> {
  const sqlite3Static = await sqlite3();
  const database = await getDb();
  return executeOnDb(sqlite3Static, database, sql, expect);
}

async function check(sql: string, expect?: Expectation): Promise<Outcome> {
  const sqlite3Static = await sqlite3();
  const database = seedDatabase(sqlite3Static, seedStatements);
  try {
    return await executeOnDb(sqlite3Static, database, sql, expect);
  } finally {
    database.close();
  }
}

async function handle(request: WorkerRequest): Promise<void> {
  try {
    const result =
      request.op === "load"
        ? await load(request.statements)
        : request.op === "check"
          ? await check(request.sql, request.expect)
          : await run(request.sql, request.expect);
    self.postMessage({ id: request.id, ok: true, result });
  } catch (err) {
    // Infrastructural failure (WASM init, crashed DB) — distinct from a
    // SQL error, which `run` reports as an ErrorOutcome instead.
    console.error("[sqlite-worker] request failed", err);
    self.postMessage({
      id: request.id,
      ok: false,
      error: (err as Error)?.message ?? String(err),
    });
  }
}

let queue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const done = queue.then(() => handle(event.data));
  queue = done.catch(() => {});
  return done;
};
