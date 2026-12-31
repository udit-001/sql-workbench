/**
 * The Engine seam (LEARN-200): the bench's only way to execute SQL.
 * Adapters: FakeEngine (tests), WasmEngine (@sqlite.org/sqlite-wasm in a
 * dedicated worker, memory DB).
 *
 * Callers never see SQLite's API — only `run(sql) → Outcome` and the
 * Check mirror `check(sql) → Outcome`. Verbatim engine error messages are
 * part of the contract: they are what the learner learns from and what the
 * journal later feeds to the agent.
 */

import type { Expectation, MatchResult } from "./verify";

/** A single cell value as SQLite reports it. */
export type SqlValue = string | number | bigint | Uint8Array | null;

export interface ResultSet {
  /** Result column names, empty for non-SELECT statements. */
  columns: string[];
  /** Rows capped at RESULT_ROW_CAP; each row aligns with `columns`. */
  rows: SqlValue[][];
  /** Total rows in the full result set, before capping. */
  rowCount: number;
  /** True when rowCount exceeds RESULT_ROW_CAP and rows was cut short. */
  truncated: boolean;
}

export interface StatementSuccess extends ResultSet {
  kind: "ok";
  /** Statement text as executed, trimmed. */
  sql: string;
  /** Statement execution time in milliseconds. */
  ms: number;
}

export interface StatementFailure {
  kind: "error";
  /** Statement text as executed, trimmed. */
  sql: string;
  /** Verbatim engine message. */
  message: string;
  /** Statement execution time in milliseconds. */
  ms: number;
}

export type StatementOutcome = StatementSuccess | StatementFailure;

export interface RunSuccess {
  kind: "ok";
  /** Every executable statement, in script order. */
  statements: StatementOutcome[];
  /** Wall-clock script execution time in milliseconds. */
  ms: number;
  match?: MatchResult;
}

export interface RunFailure {
  kind: "error";
  /** Statements executed up to and including the failing one. */
  statements: StatementOutcome[];
  /** Wall-clock script execution time in milliseconds. */
  ms: number;
  /** Verbatim message from the failing statement. */
  message: string;
  match?: MatchResult;
}

export type Outcome = RunSuccess | RunFailure;

export interface RunOptions {
  expect?: Expectation;
}

export interface Engine {
  /** Execute against the learner's working database. */
  run(sql: string, options?: RunOptions): Promise<Outcome>;
  /** Execute against a throwaway database rebuilt from the original seed
      statements. The learner's working database is never touched; when
      `expect` is supplied the last result-bearing statement's full result
      is graded and attached as `outcome.match` before the row cap is applied. */
  check(sql: string, options?: RunOptions): Promise<Outcome>;
}

/** Maximum rows the engine returns per statement; rowCount reports the true total. */
export const RESULT_ROW_CAP = 500;
