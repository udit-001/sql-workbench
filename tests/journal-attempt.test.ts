import { describe, expect, it } from "vitest";
import type { Outcome } from "../src/bench-kit/engine";
import { MemoryJournal } from "../src/bench-kit/journal";
import { createAttemptRecorder } from "../src/bench-kit/journal-attempt";
import type { Problem } from "../src/bench-kit/problem";

const okOutcome: Outcome = {
  kind: "ok",
  statements: [
    {
      kind: "ok",
      sql: "",
      columns: ["n"],
      rows: [[1]],
      rowCount: 1,
      truncated: false,
      ms: 2,
    },
  ],
  ms: 2,
};

const twoRowsOutcome: Outcome = {
  kind: "ok",
  statements: [
    {
      kind: "ok",
      sql: "",
      columns: ["n"],
      rows: [[1], [2]],
      rowCount: 2,
      truncated: false,
      ms: 2,
    },
  ],
  ms: 2,
};

function errorOutcome(message: string): Outcome {
  return {
    kind: "error",
    statements: [{ kind: "error", sql: "", message, ms: 1 }],
    ms: 1,
    message,
  };
}

const problem: Problem = {
  title: "Ratings per title",
  concept: "aggregate-null",
  test: { rows: [[1]] },
};

function setup() {
  const journal = new MemoryJournal();
  let ids = 0;
  let fixture = "ecommerce";
  const recorder = createAttemptRecorder({
    write: (event) => journal.append(event),
    recent: () => journal.list(),
    id: () => `id-${++ids}`,
    now: () => 1_700_000_000_000,
    fixture: () => fixture,
  });
  return { journal, recorder, setFixture: (next: string) => (fixture = next) };
}

describe("attempt journal", () => {
  it("a check's step.queryId equals its query event id", async () => {
    const { journal, recorder } = setup();
    await recorder.check("SELECT 1;", okOutcome, problem, { outcome: "pass" }, "agent");

    const [step, query] = await journal.list();
    expect(query).toMatchObject({ type: "query", mode: "check", actor: "agent" });
    expect(step).toMatchObject({
      type: "step",
      queryId: query?.id,
      title: problem.title,
      concept: problem.concept,
      outcome: "pass",
      actor: "agent",
    });
  });

  it("a Run journals mode 'run' with no step", async () => {
    const { journal, recorder } = setup();
    await recorder.run("SELECT 1;", okOutcome);

    const listed = await journal.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ type: "query", mode: "run", ok: true, rows: 1 });
  });

  it("a check without a problem or verdict journals only the query", async () => {
    const { journal, recorder } = setup();
    await recorder.check("SELECT 1;", okOutcome, null, undefined);

    const listed = await journal.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ type: "query", mode: "check" });
  });

  it("a repeated identical Run journals once", async () => {
    const { journal, recorder } = setup();
    await recorder.run("SELECT 1;", okOutcome, "learner");
    await recorder.run("SELECT 1;", { ...okOutcome, ms: 9 }, "learner");

    expect(await journal.list()).toHaveLength(1);
  });

  it("a repeated Run after another event or query journals again", async () => {
    const { journal, recorder } = setup();
    await recorder.run("SELECT 1;", okOutcome);
    await journal.append({ id: "reset-1", type: "dataset-reset", ts: 1, fixture: "ecommerce" });
    await recorder.run("SELECT 1;", okOutcome);
    await recorder.run("SELECT 2;", okOutcome);
    await recorder.run("SELECT 1;", okOutcome);

    const runs = (await journal.list()).filter((event) => event.type === "query");
    expect(runs.map((event) => event.sql)).toEqual(["SELECT 1;", "SELECT 2;", "SELECT 1;", "SELECT 1;"]);
  });

  it("a repeated Run with a different outcome or actor journals again", async () => {
    const { journal, recorder } = setup();
    await recorder.run("SELECT 1;", okOutcome, "learner");
    await recorder.run("SELECT 1;", twoRowsOutcome, "learner");
    await recorder.run("SELECT 1;", twoRowsOutcome, "agent");
    await recorder.run("SELECT 1;", errorOutcome("no such table: nope"), "agent");
    await recorder.run("SELECT 1;", errorOutcome("no such column: x"), "agent");

    expect(await journal.list()).toHaveLength(5);
  });

  it("a repeated mutating Run journals each time", async () => {
    const { journal, recorder } = setup();
    await recorder.run("INSERT INTO t VALUES (1);", okOutcome);
    await recorder.run("INSERT INTO t VALUES (1);", okOutcome);

    expect(await journal.list()).toHaveLength(2);
  });

  it("a repeated identical Run on another dataset journals again", async () => {
    const { journal, recorder, setFixture } = setup();
    await recorder.run("SELECT 1;", okOutcome);
    setFixture("bookshop");
    await recorder.run("SELECT 1;", okOutcome);

    expect(await journal.list()).toHaveLength(2);
  });

  it("a repeated identical Check collapses its query and step pair", async () => {
    const { journal, recorder } = setup();
    await recorder.check("SELECT 1;", okOutcome, problem, { outcome: "pass" }, "learner");
    await recorder.check("SELECT 1;", okOutcome, problem, { outcome: "pass" }, "learner");

    const listed = await journal.list();
    expect(listed.map((event) => event.type)).toEqual(["step", "query"]);
  });

  it("a repeated ungraded Check collapses its query", async () => {
    const { journal, recorder } = setup();
    await recorder.check("SELECT 1;", okOutcome, null, undefined);
    await recorder.check("SELECT 1;", okOutcome, null, undefined);

    expect(await journal.list()).toHaveLength(1);
  });

  it("a repeated Check with a different problem journals again", async () => {
    const { journal, recorder } = setup();
    await recorder.check("SELECT 1;", okOutcome, problem, { outcome: "pass" }, "learner");
    await recorder.check(
      "SELECT 1;",
      okOutcome,
      { ...problem, title: "Another problem" },
      { outcome: "pass" },
      "learner",
    );

    expect(await journal.list()).toHaveLength(4);
  });

  it("Run and Check of the same SQL stay separate entries", async () => {
    const { journal, recorder } = setup();
    await recorder.run("SELECT 1;", okOutcome);
    await recorder.check("SELECT 1;", okOutcome, null, undefined);
    await recorder.run("SELECT 1;", okOutcome);

    expect(await journal.list()).toHaveLength(3);
  });
});
