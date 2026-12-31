import { mutatesData } from "./bench";
import type { Outcome } from "./engine";
import { lastResult } from "./run-outcome";
import type { QueryEvent, StepEvent, WorkbenchEvent } from "./journal";
import type { Problem, StepVerdict } from "./problem";

export interface AttemptRecorderDeps {
  write(event: WorkbenchEvent): Promise<void>;
  /** Events already in the journal, newest first. */
  recent(): Promise<WorkbenchEvent[]>;
  id(): string;
  now(): number;
  fixture(): string;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type QueryDraft = DistributiveOmit<QueryEvent, "id" | "ts">;
type StepDraft = Omit<StepEvent, "id" | "ts" | "queryId">;

function sameActor(a?: QueryEvent["actor"], b?: QueryEvent["actor"]): boolean {
  return (a ?? "learner") === (b ?? "learner");
}

function sameQuery(event: QueryEvent, draft: QueryDraft): boolean {
  if (
    event.sql !== draft.sql ||
    event.fixture !== draft.fixture ||
    event.mode !== draft.mode ||
    !sameActor(event.actor, draft.actor) ||
    event.ok !== draft.ok
  ) {
    return false;
  }
  if (event.ok && draft.ok) return event.rows === draft.rows;
  return !event.ok && !draft.ok && event.error === draft.error;
}

function sameStep(event: StepEvent, draft: StepDraft): boolean {
  return (
    event.fixture === draft.fixture &&
    event.title === draft.title &&
    event.concept === draft.concept &&
    event.outcome === draft.outcome &&
    sameActor(event.actor, draft.actor)
  );
}

function repeatsTail(recent: WorkbenchEvent[], query: QueryDraft, step?: StepDraft): boolean {
  const newest = recent[0];
  if (!step) return newest?.type === "query" && sameQuery(newest, query);
  const paired = recent[1];
  return (
    newest?.type === "step" &&
    paired?.type === "query" &&
    newest.queryId === paired.id &&
    sameStep(newest, step) &&
    sameQuery(paired, query)
  );
}

/**
 * Journal writer for one attempt. A Run records only a query event with
 * mode "run"; a Check records mode "check" and, when graded, a step event
 * linked to that query's id. Repeating the previous attempt unchanged
 * journals nothing, so History and exports keep one entry per distinct try.
 */
export function createAttemptRecorder(deps: AttemptRecorderDeps) {
  function queryDraft(
    sql: string,
    outcome: Outcome,
    mode: QueryEvent["mode"],
    actor?: QueryEvent["actor"],
  ): QueryDraft {
    const base = {
      type: "query" as const,
      fixture: deps.fixture(),
      sql,
      mode,
      ...(actor ? { actor } : {}),
    };
    return outcome.kind === "ok"
      ? { ...base, ok: true, rows: lastResult(outcome)?.rowCount ?? 0, ms: outcome.ms }
      : { ...base, ok: false, error: outcome.message };
  }

  function stepDraft(
    problem: Problem,
    verdict: StepVerdict,
    actor?: QueryEvent["actor"],
  ): StepDraft {
    return {
      type: "step",
      fixture: deps.fixture(),
      ...(problem.title ? { title: problem.title } : {}),
      ...(problem.concept ? { concept: problem.concept } : {}),
      ...(actor ? { actor } : {}),
      outcome: verdict.outcome,
    };
  }

  function stampQuery(draft: QueryDraft): QueryEvent {
    return { id: deps.id(), ts: deps.now(), ...draft };
  }

  return {
    async run(sql: string, outcome: Outcome, actor?: QueryEvent["actor"]): Promise<void> {
      const query = queryDraft(sql, outcome, "run", actor);
      if (!mutatesData(sql) && repeatsTail(await deps.recent(), query)) return;
      await deps.write(stampQuery(query));
    },

    async check(
      sql: string,
      outcome: Outcome,
      problem: Problem | null,
      verdict: StepVerdict | undefined,
      actor?: QueryEvent["actor"],
    ): Promise<void> {
      const query = queryDraft(sql, outcome, "check", actor);
      const step = problem && verdict ? stepDraft(problem, verdict, actor) : undefined;
      if (repeatsTail(await deps.recent(), query, step)) return;
      const written = stampQuery(query);
      await deps.write(written);
      if (!step) return;
      await deps.write({ id: deps.id(), ts: deps.now(), ...step, queryId: written.id });
    },
  };
}

export type AttemptRecorder = ReturnType<typeof createAttemptRecorder>;
