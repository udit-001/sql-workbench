import { describe, expect, it } from "vitest";
import type { Outcome, StatementOutcome } from "../src/bench-kit/engine";
import { lastResult } from "../src/bench-kit/run-outcome";

function ok(sql: string, columns: string[], rows: [number][] = [[1]]): StatementOutcome {
  return {
    kind: "ok",
    sql,
    columns,
    rows,
    rowCount: rows.length,
    truncated: false,
    ms: 1,
  };
}

function err(sql: string): StatementOutcome {
  return { kind: "error", sql, message: "failed", ms: 1 };
}

describe("lastResult", () => {
  it("returns the only result-bearing statement", () => {
    const statement = ok("SELECT 1", ["n"]);
    const outcome: Outcome = { kind: "ok", statements: [statement], ms: 1 };
    expect(lastResult(outcome)).toEqual(statement);
  });

  it("returns the last statement that produced columns", () => {
    const first = ok("SELECT 1", ["n"]);
    const second = ok("SELECT 2", ["m"]);
    const outcome: Outcome = {
      kind: "ok",
      statements: [first, ok("CREATE TABLE t (x)", []), second, ok("INSERT INTO t VALUES (1)", [])],
      ms: 4,
    };
    expect(lastResult(outcome)).toEqual(second);
  });

  it("returns undefined when no statement produced columns", () => {
    const outcome: Outcome = {
      kind: "ok",
      statements: [ok("CREATE TABLE t (x)", []), ok("INSERT INTO t VALUES (1)", [])],
      ms: 2,
    };
    expect(lastResult(outcome)).toBeUndefined();
  });

  it("ignores the failing statement in an error outcome", () => {
    const first = ok("SELECT 1", ["n"]);
    const second = ok("SELECT 2", ["m"]);
    const outcome: Outcome = {
      kind: "error",
      statements: [first, second, err("SELECT * FROM missing")],
      ms: 3,
      message: "failed",
    };
    expect(lastResult(outcome)).toEqual(second);
  });
});
