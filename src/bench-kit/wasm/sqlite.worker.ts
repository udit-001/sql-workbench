/// <reference lib="webworker" />
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { RESULT_ROW_CAP, type Outcome, type SqlValue } from "../engine";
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
    callback?: (row: SqlValue[]) => void;
  }): unknown;
  close(): unknown;
}

type Sqlite3Static = {
  oo1: { DB: new (options: { filename: string; flags: string }) => DbLike };
  capi: { sqlite3_get_autocommit(db: number): number };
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

async function executeOnDb(
  sqlite3Static: Sqlite3Static,
  database: DbLike,
  sql: string,
  expect?: Expectation,
): Promise<Outcome> {
  const wasAutocommit = sqlite3Static.capi.sqlite3_get_autocommit(database.pointer);
  const t0 = performance.now();
  const columns: string[] = [];
  const collected: SqlValue[][] = [];
  const fullResult: SqlValue[][] = [];
  let rowCount = 0;
  try {
    database.exec({
      sql,
      rowMode: "array",
      columnNames: columns,
      callback: (row) => {
        if (expect) fullResult.push(row);
        if (rowCount < RESULT_ROW_CAP) collected.push(row);
        rowCount++;
      },
    });
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    try {
      if (wasAutocommit && !sqlite3Static.capi.sqlite3_get_autocommit(database.pointer)) {
        database.exec({ sql: "ROLLBACK;", rowMode: "array" });
      }
    } catch (rollbackErr) {
      console.error("[sqlite-worker] rollback failed", rollbackErr);
    }
    const outcome: Outcome = { kind: "error", message };
    if (expect) outcome.match = matchExpectation(outcome, expect);
    return outcome;
  }
  const ms = Math.max(1, Math.round(performance.now() - t0));
  const truncated = rowCount > RESULT_ROW_CAP;
  const outcome: Outcome = {
    kind: "ok",
    columns,
    rows: collected,
    rowCount,
    truncated,
    ms,
  };
  if (expect) {
    outcome.match = matchExpectation(
      { ...outcome, kind: "ok", rows: fullResult, truncated: false },
      expect,
    );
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
