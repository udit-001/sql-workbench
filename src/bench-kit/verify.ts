/**
 * Expectation comparator (LEARN-236): grades a query Outcome against a
 * problem's declared test — the single ground truth behind in-bench
 * problem verdicts, author pre-flight checks, and future headless
 * verification. Pure logic, node-testable; no DOM, no engine.
 *
 * Contract notes:
 * - The learner is graded on their RESULT, never their query text:
 *   any correct query passes (standard practice-arena behavior).
 * - Row comparison is normalized so 460.0 vs 460 and INTEGER/REAL
 *   reportings don't fail a correct answer.
 * - `order: false` (default) sorts both sides before comparing; set
 *   `order: true` only when the problem's point is ordering (ORDER BY).
 * - Engine errors are part of the verbatim contract: when the test
 *   declares `error`, a matching verbatim message PASSES — the mistake
 *   is the lesson.
 */
import type { Outcome, QueryOutcome, SqlValue } from "./engine";

export interface Expectation {
  /** Expected result rows, aligned to the actual column order. */
  rows: SqlValue[][];
  /** Optional column-name check; omit to ignore names and order. */
  columns?: string[];
  /** Row order must match exactly (default false). */
  order?: boolean;
  /** When set, the test PASSES on a verbatim engine error that contains
      this text (case-sensitive, substring match). */
  error?: string;
}

export type MatchResult =
  | { ok: true }
  | {
      ok: false;
      /** Why the attempt missed: "error" (wrong failure), "columns",
          "count", "rows". `detail` is learner-readable, single line. */
      kind: "error" | "columns" | "count" | "rows";
      detail: string;
    };

const NUMERIC_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const NUMERIC_TOLERANCE = 1e-3;

type Cell =
  | { kind: "null" }
  | { kind: "number"; value: number }
  | { kind: "text"; value: string };

function toNumber(value: SqlValue): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (NUMERIC_RE.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

function normalizeCell(value: SqlValue): Cell {
  if (value === null) return { kind: "null" };
  const numeric = toNumber(value);
  if (numeric !== null) return { kind: "number", value: numeric };
  return { kind: "text", value: String(value) };
}

function normalizeRows(rows: SqlValue[][]): Cell[][] {
  return rows.map((row) => row.map(normalizeCell));
}

function displayCell(cell: Cell): string {
  if (cell.kind === "null") return "NULL";
  return String(cell.value);
}

function cellEquals(a: Cell, b: Cell): boolean {
  if (a.kind === "null" || b.kind === "null") return a.kind === b.kind;
  if (a.kind === "number" && b.kind === "number") {
    return (
      Math.abs(a.value - b.value) <=
      NUMERIC_TOLERANCE * Math.max(1, Math.abs(a.value), Math.abs(b.value))
    );
  }
  if (a.kind !== b.kind) return false;
  return a.kind === "text" && b.kind === "text" && a.value === b.value;
}

function compareCells(a: Cell, b: Cell): number {
  const order = { null: 0, number: 1, text: 2 } as const;
  if (a.kind !== b.kind) return order[a.kind] - order[b.kind];
  if (a.kind === "number" && b.kind === "number") return a.value - b.value;
  if (a.kind === "text" && b.kind === "text") return a.value.localeCompare(b.value);
  return 0;
}

export function matchExpectation(outcome: Outcome, expect: Expectation): MatchResult {
  if (outcome.match) return outcome.match;
  if (expect.error !== undefined) {
    if (outcome.kind === "error" && outcome.message.includes(expect.error)) return { ok: true };
    return {
      ok: false,
      kind: "error",
      detail: outcome.kind === "error"
        ? "failed with a different error than this problem tests for"
        : "the problem expects a query failure — this run succeeded",
    };
  }

  if (outcome.kind === "error") {
    return { ok: false, kind: "rows", detail: "the query failed before producing rows" };
  }
  return matchRows(outcome, expect);
}

function matchRows(outcome: QueryOutcome, expect: Expectation): MatchResult {
  if (expect.columns && !columnsEqual(outcome.columns, expect.columns)) {
    return {
      ok: false,
      kind: "columns",
      detail: `result columns are [${outcome.columns.join(", ")}], expected [${expect.columns.join(", ")}]`,
    };
  }

  if (outcome.truncated && outcome.rowCount !== expect.rows.length) {
    return {
      ok: false,
      kind: "count",
      detail: `query returned ${outcome.rowCount} rows, expected ${expect.rows.length}`,
    };
  }

  const actualRows = normalizeRows(outcome.rows);
  const expectedRows = normalizeRows(expect.rows);

  if (actualRows.length !== expectedRows.length) {
    return {
      ok: false,
      kind: "count",
      detail: `query returned ${actualRows.length} rows, expected ${expectedRows.length}`,
    };
  }

  const left = expect.order ? actualRows : sortRows(actualRows);
  const right = expect.order ? expectedRows : sortRows(expectedRows);

  for (let i = 0; i < left.length; i++) {
    const got = left[i];
    const want = right[i];
    if (!got || !want || !rowEquals(got, want)) {
      return {
        ok: false,
        kind: "rows",
        detail: `row ${i + 1} differs — expected (${want?.map(displayCell).join(", ") ?? ""}), got (${got?.map(displayCell).join(", ") ?? ""})`,
      };
    }
  }
  return { ok: true };
}

function rowEquals(a: Cell[], b: Cell[]): boolean {
  return a.length === b.length && a.every((v, i) => cellEquals(v, b[i]!));
}

function columnsEqual(actual: string[], expected: string[]): boolean {
  return actual.length === expected.length && actual.every((c, i) => c === expected[i]);
}

function sortRows(rows: Cell[][]): Cell[][] {
  return [...rows].sort((a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const cmp = compareCells(a[i] ?? { kind: "null" }, b[i] ?? { kind: "null" });
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
}
