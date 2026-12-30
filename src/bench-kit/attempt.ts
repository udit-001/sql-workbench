/**
 * Run/Check attempt state: blank SQL, ok result, or an engine failure that
 * may have triggered recovery. Both the UI and agent/command paths use it.
 */
import {
  recoveryReason,
  STOPPED_QUERY_MESSAGE,
  type RecoveryReason,
} from "./recovery";

const BLANK_QUERY_MESSAGE = "blank query — nothing to run";

export interface AttemptDeps {
  isEngineFailure(err: unknown): boolean;
  /** Resolves true when the engine is usable again. The reason separates a
      learner Stop (no crash copy) from a real crash. */
  recover(err: unknown, reason: RecoveryReason): Promise<boolean>;
  onFatal(err: unknown): void;
}

export type AttemptResult<T> =
  | { status: "blank" }
  | { status: "ok"; value: T }
  | { status: "failed"; error: Error };

export async function runAttempt<T>(
  sql: string,
  execute: () => Promise<T>,
  deps: AttemptDeps,
): Promise<AttemptResult<T>> {
  if (!sql.trim()) return { status: "blank" };
  try {
    return { status: "ok", value: await execute() };
  } catch (err) {
    if (deps.isEngineFailure(err)) {
      const reason = recoveryReason(err);
      const recovered = await deps.recover(err, reason);
      if (reason === "stop") {
        return { status: "failed", error: new Error(STOPPED_QUERY_MESSAGE) };
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        status: "failed",
        error: new Error(`${recovered ? "engine restarted" : "engine failed"}: ${message}`),
      };
    }
    deps.onFatal(err);
    return { status: "failed", error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/** Public bench.run() policy: blank SQL is the only undefined result; a
    failed attempt throws its recovered engine error. */
export function resolveRunAttempt<T>(
  attempt: AttemptResult<T | undefined>,
): T | undefined {
  if (attempt.status === "blank") return undefined;
  if (attempt.status === "failed") throw attempt.error;
  if (attempt.value === undefined) throw new Error("engine returned no outcome");
  return attempt.value;
}

/** Empty SQL is the only case that reports "blank query"; engine death
    rejects with the recovered failure reason. */
export async function gradedAttempt<T>(
  sql: string,
  check: (sql: string) => Promise<T | undefined>,
  deps: AttemptDeps,
): Promise<T> {
  const result = await runAttempt(sql, () => check(sql), deps);
  if (result.status === "blank") throw new Error(BLANK_QUERY_MESSAGE);
  if (result.status === "failed") throw result.error;
  if (result.value === undefined) throw new Error("engine returned no outcome");
  return result.value;
}
