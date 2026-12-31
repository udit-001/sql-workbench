import { describe, expect, it } from "vitest";
import { matchExpectation, type Expectation, type MatchResult } from "../src/bench-kit/verify";
import {
  RESULT_ROW_CAP,
  type Outcome,
  type SqlValue,
  type StatementSuccess,
} from "../src/bench-kit/engine";

function okResult(
  columns: string[],
  rows: (string | number | bigint | null)[][],
  overrides: Partial<StatementSuccess> & { match?: MatchResult } = {},
): Outcome {
  const { match, ...statementOverrides } = overrides;
  const statement: StatementSuccess = {
    kind: "ok",
    sql: "",
    columns,
    rows: rows as SqlValue[][],
    rowCount: rows.length,
    truncated: false,
    ms: 3,
    ...statementOverrides,
  };
  return {
    kind: "ok",
    statements: [statement],
    ms: statement.ms,
    ...(match ? { match } : {}),
  };
}

function errorResult(message: string): Outcome {
  return {
    kind: "error",
    statements: [{ kind: "error", sql: "", message, ms: 1 }],
    ms: 1,
    message,
  };
}

describe("matchExpectation — rows", () => {
  const expect2: Expectation = { rows: [["Ada", 2], ["Grace", 1]] };

  it("passes on an exact match", () => {
    expect(matchExpectation(okResult(["name", "n"], [["Ada", 2], ["Grace", 1]]), expect2)).toEqual({ ok: true });
  });

  it("passes regardless of row order unless order is required", () => {
    expect(matchExpectation(okResult(["name", "n"], [["Grace", 1], ["Ada", 2]]), expect2)).toEqual({ ok: true });
    expect(
      matchExpectation(okResult(["name", "n"], [["Grace", 1], ["Ada", 2]]), { ...expect2, order: true }).ok,
    ).toBe(false);
  });

  it("normalizes numeric shapes: 460.0 vs 460 and REAL vs INTEGER compare equal", () => {
    expect(
      matchExpectation(okResult(["v"], [[460]]), { rows: [[460.0]] }),
    ).toEqual({ ok: true });
    expect(
      matchExpectation(okResult(["v"], [["460"]]), { rows: [[460]] }),
    ).toEqual({ ok: true });
  });

  it("compares integers exactly", () => {
    expect(
      matchExpectation(okResult(["count"], [[1001]]), { rows: [[1000]] }).ok,
    ).toBe(false);
    expect(
      matchExpectation(okResult(["total"], [[2001000]]), { rows: [[2000000]] }).ok,
    ).toBe(false);
  });

  it("allows half a unit in the expected value's last decimal place", () => {
    expect(
      matchExpectation(okResult(["v"], [[4.33333]]), { rows: [[4.33]] }),
    ).toEqual({ ok: true });
    expect(
      matchExpectation(okResult(["v"], [[4.5]]), { rows: [[4.33]] }).ok,
    ).toBe(false);
  });

  it("falls back to a 1e-9 relative tolerance when expected has no fixed decimals", () => {
    expect(
      matchExpectation(okResult(["v"], [[0.0010000000001]]), { rows: [["1e-3"]] }),
    ).toEqual({ ok: true });
    expect(
      matchExpectation(okResult(["v"], [[0.00100000001]]), { rows: [["1e-3"]] }).ok,
    ).toBe(false);
  });

  it("distinguishes NULL from an empty string", () => {
    expect(matchExpectation(okResult(["v"], [[null]]), { rows: [[""]] }).ok).toBe(false);
    expect(matchExpectation(okResult(["v"], [[""]]), { rows: [[null]] }).ok).toBe(false);
    expect(matchExpectation(okResult(["v"], [[null]]), { rows: [[null]] })).toEqual({ ok: true });
  });

  it("passes results over the row cap when the worker graded the full set", () => {
    const rows = Array.from({ length: RESULT_ROW_CAP + 50 }, (_, i) => [i]);
    const full = matchExpectation(okResult(["n"], rows), { rows });
    const capped = okResult(["n"], rows.slice(0, RESULT_ROW_CAP), {
      rowCount: rows.length,
      truncated: true,
      match: full,
    });
    expect(matchExpectation(capped, { rows })).toEqual({ ok: true });
    expect(
      matchExpectation(
        okResult(["n"], rows.slice(0, RESULT_ROW_CAP), { rowCount: rows.length, truncated: true }),
        { rows },
      ).ok,
    ).toBe(false);
  });

  it("passes on the same rows in different columns layout only when columns align", () => {
    // Column NAMES are optional: identical values pass with different names.
    expect(matchExpectation(okResult(["x", "y"], [["Ada", 2]]), { rows: [["Ada", 2]] })).toEqual({ ok: true });
    expect(
      matchExpectation(okResult(["x", "y"], [["Ada", 2]]), { rows: [["Ada", 2]], columns: ["name", "n"] }),
    ).toEqual({ ok: false, kind: "columns", detail: "result columns are [x, y], expected [name, n]" });
  });

  it("fails with a count reason when row counts differ", () => {
    const r = matchExpectation(okResult(["name"], [["Ada"], ["Grace"]]), { rows: [["Ada"]] });
    expect(r).toEqual({ ok: false, kind: "count", detail: "query returned 2 rows, expected 1" });
  });

  it("fails with a row reason naming the first differing row", () => {
    const r = matchExpectation(okResult(["name"], [["Ada"], ["Grace"]]), { rows: [["Ada"], ["Grxce"]] });
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ kind: "rows", detail: "row 2 differs — expected (Grxce), got (Grace)" });
  });

  it("fails truncated results by count before any row comparison", () => {
    const r = matchExpectation(
      okResult(["name"], [["A"], ["B"], ["C"]], { rowCount: 3, truncated: true, rows: [["A"]] }),
      { rows: [["A"], ["B"]] },
    );
    // rows normalized from the capped slice → length 1 vs 2: count reason,
    // and the detail quotes the TRUE rowCount (3), not the capped slice.
    expect(r).toEqual({ ok: false, kind: "count", detail: "query returned 3 rows, expected 2" });
  });
});

describe("matchExpectation — expected errors", () => {
  it("passes when the run fails with the tested verbatim error (substring)", () => {
    const outcome: Outcome = errorResult("no such column: regon");
    expect(matchExpectation(outcome, { rows: [], error: "no such column" })).toEqual({ ok: true });
  });

  it("fails when a different error occurs, quoting nothing (verbatim surfaces elsewhere)", () => {
    const r = matchExpectation(errorResult("syntax error"), { rows: [], error: "no such column" });
    expect(r).toEqual({ ok: false, kind: "error", detail: "failed with a different error than this problem tests for" });
  });

  it("fails when the problem expects failure but the run succeeds", () => {
    const r = matchExpectation(okResult(["x"], [[1]]), { rows: [], error: "no such column" });
    expect(r).toEqual({ ok: false, kind: "error", detail: "the problem expects a query failure — this run succeeded" });
  });
});

describe("matchExpectation — query errored against a rows test", () => {
  it("misses with a rows reason instead of crashing", () => {
    const r = matchExpectation(errorResult("no such table: books"), { rows: [["x"]] });
    expect(r).toEqual({ ok: false, kind: "rows", detail: "the query failed before producing rows" });
  });
});
