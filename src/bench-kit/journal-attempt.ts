import type { Outcome } from "./engine";
import type { QueryEvent, StepEvent, WorkbenchEvent } from "./journal";
import type { Problem, StepVerdict } from "./problem";

export interface AttemptRecorderDeps {
  write(event: WorkbenchEvent): Promise<void>;
  id(): string;
  now(): number;
  fixture(): string;
}

/**
 * Journal writer for one attempt. A Run records only a query event with
 * mode "run"; a Check records mode "check" and, when graded, a step event
 * linked to that query's id.
 */
export function createAttemptRecorder(deps: AttemptRecorderDeps) {
  async function recordQuery(
    sql: string,
    outcome: Outcome,
    mode: QueryEvent["mode"],
    actor?: QueryEvent["actor"],
  ): Promise<QueryEvent> {
    const base = { id: deps.id(), ts: deps.now(), fixture: deps.fixture(), sql, mode };
    const event: QueryEvent =
      outcome.kind === "ok"
        ? { ...base, type: "query", ok: true, rows: outcome.rowCount, ms: outcome.ms, ...(actor ? { actor } : {}) }
        : { ...base, type: "query", ok: false, error: outcome.message, ...(actor ? { actor } : {}) };
    await deps.write(event);
    return event;
  }

  return {
    async run(sql: string, outcome: Outcome, actor?: QueryEvent["actor"]): Promise<void> {
      await recordQuery(sql, outcome, "run", actor);
    },

    async check(
      sql: string,
      outcome: Outcome,
      problem: Problem | null,
      verdict: StepVerdict | undefined,
      actor?: QueryEvent["actor"],
    ): Promise<void> {
      const query = await recordQuery(sql, outcome, "check", actor);
      if (!problem || !verdict) return;
      const step: StepEvent = {
        id: deps.id(),
        ts: deps.now(),
        fixture: deps.fixture(),
        type: "step",
        queryId: query.id,
        ...(problem.title ? { title: problem.title } : {}),
        ...(problem.concept ? { concept: problem.concept } : {}),
        ...(actor ? { actor } : {}),
        outcome: verdict.outcome,
      };
      await deps.write(step);
    },
  };
}

export type AttemptRecorder = ReturnType<typeof createAttemptRecorder>;
