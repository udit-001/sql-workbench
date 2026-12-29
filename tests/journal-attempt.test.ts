import { describe, expect, it } from "vitest";
import type { Outcome } from "../src/bench-kit/engine";
import { MemoryJournal } from "../src/bench-kit/journal";
import { createAttemptRecorder } from "../src/bench-kit/journal-attempt";
import type { Problem } from "../src/bench-kit/problem";

const okOutcome: Outcome = {
  kind: "ok",
  columns: ["n"],
  rows: [[1]],
  rowCount: 1,
  truncated: false,
  ms: 2,
};

const problem: Problem = {
  title: "Ratings per title",
  concept: "aggregate-null",
  test: { rows: [[1]] },
};

function setup() {
  const journal = new MemoryJournal();
  let ids = 0;
  const recorder = createAttemptRecorder({
    write: (event) => journal.append(event),
    id: () => `id-${++ids}`,
    now: () => 1_700_000_000_000,
    fixture: () => "ecommerce",
  });
  return { journal, recorder };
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
});
