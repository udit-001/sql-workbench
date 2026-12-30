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
import type { JournalSession } from "../bench-kit/journal-session";
import type { CsvImports } from "../ui/csv-imports";
import type { BenchViews } from "../ui/bench-views";
import type { ProblemSlot } from "../ui/problem-slot";
import type { SqlEditor } from "../ui/sql-editor";
import type { WasmEngine } from "../bench-kit/wasm/wasm-engine";
import { WorkerRpcError } from "../bench-kit/wasm/worker-rpc";

export interface QueryControllerOptions {
  host: HTMLElement;
  engine: WasmEngine;
  bench: Bench;
  ui: {
    setStatus(text: string): void;
    showStopped(): void;
    showBootError(message: string): void;
  };
  editor: SqlEditor;
  problem: ProblemSlot;
  attempts: JournalSession["attempts"];
  schema: Pick<SchemaSession, "refresh">;
  imports: Pick<CsvImports, "isModalOpen">;
  views: Pick<BenchViews, "showResultsAfterCompletion">;
  recoverEngine(reason: RecoveryReason): Promise<void>;
  runButton: HTMLButtonElement;
  checkButton: HTMLButtonElement;
  stopButton: HTMLButtonElement;
}

export interface QueryController {
  run(sql: string, actor?: "learner" | "agent"): Promise<Outcome | undefined>;
  checkAnswer(sql: string, actor?: "learner" | "agent"): Promise<CheckResult | undefined>;
  runGraded(sql: string, actor?: "learner" | "agent"): Promise<CheckResult>;
}

export function createQueryController(options: QueryControllerOptions): QueryController {
  const {
    host,
    engine,
    bench,
    ui,
    editor,
    problem,
    attempts,
    schema,
    imports,
    recoverEngine,
  } = options;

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

  options.runButton.addEventListener("click", () => void run(editor.value).catch(() => {}));
  options.checkButton.addEventListener("click", () => {
    if (!options.checkButton.disabled) void checkAnswer(editor.value).catch(() => {});
  });
  options.stopButton.addEventListener("click", () => {
    engine.stop();
    ui.showStopped();
    void recoverEngine("stop");
  });
  host.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      if (imports.isModalOpen()) return;
      if (event.shiftKey) {
        if (!problem.current() || options.checkButton.disabled) return;
        event.preventDefault();
        void checkAnswer(editor.value).catch(() => {});
        return;
      }
      if (options.runButton.disabled) return;
      event.preventDefault();
      void run(editor.value).catch(() => {});
    }
  });

  return {
    run,
    checkAnswer,
    async runGraded(sql, actor) {
      const loadedProblem = problem.current();
      const result = await gradedAttempt(sql, () => bench.check(sql), attemptDeps);
      return recordCheck(sql, result, loadedProblem, actor);
    },
  };
}
