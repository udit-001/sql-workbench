import { describe, expect, it } from "vitest";
import { Bench, DIRTY_CHECK_NOTE, mutatesData, type BenchUi } from "../src/bench-kit/bench";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import type { Problem, StepVerdict } from "../src/bench-kit/problem";

function recordingUi(): { ui: BenchUi; events: string[]; outcomes: unknown[]; verdicts: (StepVerdict | undefined)[] } {
  const events: string[] = [];
  const outcomes: unknown[] = [];
  const verdicts: (StepVerdict | undefined)[] = [];
  return {
    events,
    outcomes,
    verdicts,
    ui: {
      setRunning(running) {
        events.push(running ? "running" : "idle");
      },
      showOutcome(outcome) {
        events.push("outcome");
        outcomes.push(outcome);
      },
      showVerdict(verdict) {
        events.push("verdict");
        verdicts.push(verdict);
      },
    },
  };
}

describe("Bench orchestrator", () => {
  it("runs the query and hands the outcome to the UI", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["id"], rows: [[1]], ms: 2 }));
    const { ui, events } = recordingUi();
    const bench = new Bench(engine, ui);

    const outcome = await bench.submit("SELECT id FROM customers");

    expect(outcome).toMatchObject({ kind: "ok", statements: [{ kind: "ok", rowCount: 1 }] });
    expect(engine.calls).toEqual(["SELECT id FROM customers"]);
    expect(events).toEqual(["running", "outcome", "verdict", "idle"]);
  });

  it("surfaces engine errors as outcomes instead of throwing", async () => {
    const engine = new FakeEngine(() => errorOutcome("no such column: regon"));
    const { ui, outcomes } = recordingUi();

    const outcome = await new Bench(engine, ui).submit("SELECT regon");

    expect(outcome).toMatchObject({ kind: "error", message: "no such column: regon" });
    expect(outcomes).toHaveLength(1);
  });

  it("ignores blank queries without touching engine or UI", async () => {
    for (const sql of ["", "   \n\t  "]) {
      const engine = new FakeEngine(() => okOutcome({ columns: [], rows: [] }));
      const { ui, events } = recordingUi();

      const outcome = await new Bench(engine, ui).submit(sql);

      expect(outcome).toBeUndefined();
      expect(engine.calls).toEqual([]);
      expect(events).toEqual([]);
    }
  });

  it("returns to idle even when the engine rejects unexpectedly", async () => {
    const engine = new FakeEngine(() => Promise.reject(new Error("worker gone")));
    const { ui, events } = recordingUi();

    await expect(new Bench(engine, ui).submit("SELECT 1")).rejects.toThrow("worker gone");
    expect(events).toEqual(["running", "idle"]);
  });
});

describe("mutatesData", () => {
  it.each([
    ["SELECT 1", false],
    ["  \n  select id from customers", false],
    ["-- try this\nDELETE FROM customers", true], // comment skipped → DELETE is the first keyword
    ["/* c */ WITH x AS (SELECT 1) SELECT * FROM x", false],
    ["WITH old AS (SELECT id FROM customers WHERE id < 5) DELETE FROM customers WHERE id IN old", true],
    ["WITH old AS (SELECT id FROM customers WHERE id < 5) UPDATE customers SET name = 'x' WHERE id IN old", true],
    ["WITH old AS (SELECT id FROM customers WHERE id < 5) INSERT INTO archive SELECT * FROM old", true],
    ["WITH old AS (SELECT id FROM customers WHERE id IN (SELECT id FROM customers)) SELECT * FROM old", false],
    ["WITH RECURSIVE n AS (SELECT 1 UNION ALL SELECT n + 1 FROM n WHERE n < 3) SELECT * FROM n", false],
    ["WITH a AS (SELECT 1), b AS (SELECT 2) DELETE FROM customers", true],
    ["EXPLAIN SELECT 1", false],
    ["VALUES (1)", false],
    ["", false],
    ["   ", false],
    ["DELETE FROM customers", true],
    ["insert into t values (1)", true],
    ["UPDATE t SET x = 1", true],
    ["CREATE TABLE t (id)", true],
    ["DROP TABLE t", true],
    ["PRAGMA user_version = 3", true], // pragma can mutate; assume dirty
    // First-statement heuristic, pinned deliberately: a leading SELECT
    // followed by a hidden DELETE is out of scope for a UI classifier.
    ["SELECT 1; DELETE FROM customers", false],
  ])("classifies %j as mutates=%j", (sql, expected) => {
    expect(mutatesData(sql)).toBe(expected);
  });
});

describe("Bench dirty tracking", () => {
  it("marks dirty on mutation attempts, clears on markSeeded", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: [], rows: [] }));
    const { ui } = recordingUi();
    const bench = new Bench(engine, ui);

    expect(bench.dirtySinceSeed).toBe(false);
    await bench.submit("SELECT 1");
    expect(bench.dirtySinceSeed).toBe(false);
    await bench.submit("DELETE FROM customers");
    expect(bench.dirtySinceSeed).toBe(true);
    await bench.submit(""); // blank no-op doesn't dirty
    expect(bench.dirtySinceSeed).toBe(true);
    bench.markSeeded();
    expect(bench.dirtySinceSeed).toBe(false);
  });

  it("notifies dirty listeners only when the dirty state changes", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: [], rows: [] }));
    const { ui } = recordingUi();
    const bench = new Bench(engine, ui);
    const seen: boolean[] = [];
    bench.onDirtyChange((dirty) => seen.push(dirty));

    await bench.submit("SELECT 1");
    await bench.submit("DELETE FROM customers");
    await bench.submit("INSERT INTO customers VALUES (1)");
    bench.markSeeded();
    bench.markSeeded();

    expect(seen).toEqual([true, false]);
  });

  it("marks dirty even when the mutation errors — earlier statements may have applied", async () => {
    const engine = new FakeEngine(() => errorOutcome("near \"bogus\": syntax error"));
    const { ui } = recordingUi();
    const bench = new Bench(engine, ui);

    await bench.submit("INSERT INTO t VALUES (1); bogus");
    expect(bench.dirtySinceSeed).toBe(true);
  });
});

describe("Bench run path (exploration)", () => {
  const problem: Problem = {
    title: "Books nobody reviewed",
    concept: "left-join",
    test: { rows: [["The Pragmatic Programmer"]] },
  };

  it("does not grade, request a match, or mark dirty on a Run", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    verdicts.length = 0;

    const outcome = await bench.submit("SELECT title FROM books");

    expect(outcome).toMatchObject({ kind: "ok" });
    expect(engine.calls).toEqual(["SELECT title FROM books"]);
    expect(engine.runOptions).toEqual([undefined]);
    expect(engine.checkCalls).toEqual([]);
    expect(verdicts).toEqual([undefined]);
    expect(bench.dirtySinceSeed).toBe(false);
  });

  it("keeps a verdict produced by an earlier Check visible as stale after a Run", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    await bench.check("SELECT title FROM books");
    expect(verdicts[verdicts.length - 1]).toEqual({ outcome: "pass" });

    await bench.submit("SELECT 'another'");
    expect(verdicts[verdicts.length - 1]).toEqual({ outcome: "pass", stale: true });
  });

  it("replaces a stale verdict with a fresh one on the next Check", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    await bench.check("SELECT title FROM books");
    await bench.submit("SELECT 'another'");
    expect(verdicts[verdicts.length - 1]).toEqual({ outcome: "pass", stale: true });

    await bench.check("SELECT title FROM books");
    expect(verdicts[verdicts.length - 1]).toEqual({ outcome: "pass" });
  });

  it("clears the verdict so the next Run does not revive it as stale", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    await bench.check("SELECT title FROM books");
    expect(verdicts[verdicts.length - 1]).toEqual({ outcome: "pass" });

    bench.clearVerdict();
    expect(verdicts[verdicts.length - 1]).toBeUndefined();
    await bench.submit("SELECT 'another'");
    expect(verdicts[verdicts.length - 1]).toBeUndefined();
  });

  it("clears a stale verdict when no problem is loaded for the next Check", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    await bench.check("SELECT title FROM books");
    await bench.submit("SELECT 'another'");
    bench.setProblem(null);
    await bench.check("SELECT title FROM books");
    expect(verdicts[verdicts.length - 1]).toBeUndefined();
  });
});

describe("Bench Check answer (original data)", () => {
  const problem: Problem = {
    title: "Books nobody reviewed",
    concept: "left-join",
    test: { rows: [["The Pragmatic Programmer"]] },
  };

  it("runs through engine.check with expect and grades a pass", async () => {
    const engine = new FakeEngine(
      () => okOutcome({ columns: ["title"], rows: [["Run result"]] }),
      () => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }),
    );
    const { ui, events, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    verdicts.length = 0;
    events.length = 0;

    const result = await bench.check("SELECT b.title FROM books b ...");

    expect(result).toMatchObject({ outcome: { kind: "ok" }, verdict: { outcome: "pass" } });
    expect(engine.checkCalls).toEqual(["SELECT b.title FROM books b ..."]);
    expect(engine.checkOptions).toEqual([{ expect: problem.test }]);
    expect(engine.runCalls).toEqual([]);
    expect(verdicts).toEqual([{ outcome: "pass" }]);
    expect(events).toEqual(["running", "outcome", "verdict", "idle"]);
    expect(bench.currentProblem).toBe(problem);
  });

  it("grades a wrong attempt as miss with the comparator's detail", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["Wrong Book"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);

    const result = await bench.check("SELECT 'Wrong Book'");

    expect(result?.verdict?.outcome).toBe("miss");
    expect(result?.verdict?.outcome === "miss" && result.verdict.detail).toContain("row 1 differs");
    expect(verdicts.filter((v) => v !== undefined)).toEqual([result?.verdict]);
  });

  it("clears the verdict when a new problem is set — a swapped slot starts fresh", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["Wrong Book"]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    await bench.check("SELECT 'Wrong Book'");
    expect(verdicts[verdicts.length - 1]?.outcome).toBe("miss");

    bench.setProblem({ test: { rows: [] } });
    expect(verdicts[verdicts.length - 1]).toBeUndefined();
  });

  it("does not grade when no problem is set — Check runs without expect", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["id"], rows: [[1]] }));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);

    const result = await bench.check("SELECT 1");

    expect(result).toMatchObject({ outcome: { kind: "ok" } });
    expect(result?.verdict).toBeUndefined();
    expect(engine.checkCalls).toEqual(["SELECT 1"]);
    expect(engine.checkOptions).toEqual([undefined]);
    expect(verdicts).toEqual([undefined]);
  });

  it("grades an expected-error problem on the verbatim engine message", async () => {
    const engine = new FakeEngine(() => errorOutcome("no such column: regon"));
    const { ui, verdicts } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem({ test: { rows: [], error: "no such column" } });

    await bench.check("SELECT regon");
    expect(verdicts.filter((v) => v !== undefined)).toEqual([{ outcome: "pass" }]);
  });

  it("adds the dirty-copy note when the learner's data changed, without touching dirty state", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    await bench.submit("DELETE FROM books");

    const result = await bench.check("SELECT title FROM books");

    expect(result?.verdict).toMatchObject({ outcome: "pass", note: DIRTY_CHECK_NOTE });
    expect(bench.dirtySinceSeed).toBe(true);
  });

  it("omits the dirty-copy note when the learner's copy is still pristine", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["title"], rows: [["The Pragmatic Programmer"]] }));
    const { ui } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);

    const result = await bench.check("SELECT title FROM books");

    expect(result?.verdict).toEqual({ outcome: "pass" });
  });

  it("ignores blank Check queries without touching engine or UI", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: [], rows: [] }));
    const { ui, events } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    events.length = 0;

    expect(await bench.check("   ")).toBeUndefined();
    expect(engine.checkCalls).toEqual([]);
    expect(events).toEqual([]);
  });

  it("returns to idle even when Check's engine rejects unexpectedly", async () => {
    const engine = new FakeEngine(
      () => okOutcome({ columns: [], rows: [] }),
      () => Promise.reject(new Error("worker gone")),
    );
    const { ui, events } = recordingUi();
    const bench = new Bench(engine, ui);
    bench.setProblem(problem);
    events.length = 0;

    await expect(bench.check("SELECT 1")).rejects.toThrow("worker gone");
    expect(events).toEqual(["running", "idle"]);
  });
});
