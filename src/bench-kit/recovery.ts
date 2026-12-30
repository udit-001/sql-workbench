export type RecoveryReason = "crash" | "stop";

/** The abort reason WasmEngine.stop() hands to pending callers. */
export const STOPPED_QUERY_REASON = "the query was stopped";

/** Result-line text for a query the learner stopped. */
export const STOPPED_QUERY_MESSAGE = "Query stopped";

/** Classify an engine failure as a learner Stop or a real crash. */
export function recoveryReason(err: unknown): RecoveryReason {
  return err instanceof Error && err.message === STOPPED_QUERY_REASON ? "stop" : "crash";
}

const RECOVERY_COPY: Record<RecoveryReason, { progress: string; done: string }> = {
  crash: {
    progress: "The database engine crashed — restarting…",
    done: "The database engine restarted — run your query again",
  },
  stop: {
    progress: "Query stopped - data reset to the original",
    done: "Query stopped - data reset to the original",
  },
};

/** Status while recovery respawns the worker and re-seeds the dataset. */
export function recoveryProgressMessage(reason: RecoveryReason): string {
  return RECOVERY_COPY[reason].progress;
}

/** Status once recovery finished and the learner can run again. */
export function recoveryDoneMessage(reason: RecoveryReason): string {
  return RECOVERY_COPY[reason].done;
}
