import {
  gradedAttempt,
  resolveRunAttempt,
  runAttempt,
  type AttemptDeps,
} from "../bench-kit/attempt";
import type { Bench, CheckResult } from "../bench-kit/bench";
import { mutatesData } from "../bench-kit/bench";
import type { Outcome } from "../bench-kit/engine";
import type { RecoveryReason } from "../bench-kit/recovery";
import type { SchemaSession } from "../bench-kit/schema-session";
import type { AttemptRecorder } from "../bench-kit/journal-attempt";
import type { BenchViews } from "../ui/bench-views";
import type { UiFeedback } from "../ui/dom-ui";
import type { ProblemSlot } from "../ui/problem-slot";
import type { WasmEngine } from "../bench-kit/wasm/wasm-engine";
import { WorkerRpcError } from "../bench-kit/wasm/worker-rpc";

export interface QueryControllerOptions {
  engine: WasmEngine;
  bench: Bench;
  ui: UiFeedback;
  problem: ProblemSlot;
  attempts: AttemptRecorder;
  schema: Pick<SchemaSession, "refresh">;
  views: Pick<BenchViews, "showResultsAfterCompletion">;
  recoverEngine(reason: RecoveryReason): Promise<void>;
}

export interface QueryController {
  run(sql: string, actor?: "learner" | "agent"): Promise<Outcome | undefined>;
  checkAnswer(sql: string, actor?: "learner" | "agent"): Promise<CheckResult | undefined>;
  runGraded(sql: string, actor?: "learner" | "agent"): Promise<CheckResult>;
  stop(): void;
}

export function createQueryController(options: QueryControllerOptions): QueryController {
  const { engine, bench, ui, problem, attempts, schema, recoverEngine } = options;

  const attemptDeps: AttemptDeps = {
    isEngineFailure: (err) => engine.dead || err instanceof WorkerRpcError,
    recover: async (err, reason) => {
      if (reason !== "stop") console.error("[sql-workbench] engine failure", err);
      await recoverEngine(reason);
      return !engine.dead;
    },
    onFatal: (err) => {
      console.error("[sql-workbench] engine failure", err);
      ui.showBootError("The database engine failed — reload the page to restart it.");
    },
  };

  async function run(sql: string, actor?: "learner" | "agent"): Promise<Outcome | undefined> {
    const attempt = await runAttempt(sql, () => bench.submit(sql), attemptDeps);
    if (attempt.status !== "blank") options.views.showResultsAfterCompletion();
    const outcome = resolveRunAttempt(attempt);
    if (outcome) await attempts.run(sql.trim(), outcome, actor);
    if (actor === "agent") ui.setStatus("Agent run — see the result above");
    if (mutatesData(sql)) void schema.refresh().catch(() => {});
    return outcome;
  }

  async function recordCheck(
    sql: string,
    result: CheckResult,
    loadedProblem: ReturnType<ProblemSlot["current"]>,
    actor?: "learner" | "agent",
  ): Promise<CheckResult> {
    await attempts.check(sql.trim(), result.outcome, loadedProblem, result.verdict, actor);
    if (actor === "agent") ui.setStatus("Agent run — see the result above");
    return result;
  }

  async function checkAnswer(
    sql: string,
    actor?: "learner" | "agent",
  ): Promise<CheckResult | undefined> {
    const loadedProblem = problem.current();
    const attempt = await runAttempt(sql, () => bench.check(sql), attemptDeps);
    if (attempt.status === "blank") return undefined;
    options.views.showResultsAfterCompletion();
    if (attempt.status === "failed") throw attempt.error;
    const result = attempt.value;
    if (!result) return undefined;
    return recordCheck(sql, result, loadedProblem, actor);
  }

  return {
    run,
    checkAnswer,
    async runGraded(sql, actor) {
      const loadedProblem = problem.current();
      const result = await gradedAttempt(sql, () => bench.check(sql), attemptDeps);
      return recordCheck(sql, result, loadedProblem, actor);
    },
    stop() {
      engine.stop();
      ui.showStopped();
      void recoverEngine("stop");
    },
  };
}
