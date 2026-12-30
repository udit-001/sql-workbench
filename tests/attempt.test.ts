import { describe, expect, it, vi } from "vitest";
import { gradedAttempt, resolveRunAttempt, runAttempt, type AttemptDeps } from "../src/bench-kit/attempt";
import { handleCommand } from "../src/bench-kit/commands";
import { WorkerRpcError } from "../src/bench-kit/wasm/worker-rpc";
import { okOutcome } from "../src/bench-kit/fake-engine";

function deps() {
  return {
    isEngineFailure: (err: unknown) => err instanceof WorkerRpcError,
    recover: vi.fn(async () => true),
    onFatal: vi.fn(),
  } satisfies AttemptDeps;
}

describe("runAttempt", () => {
  it("treats empty SQL as blank without touching the engine", async () => {
    const execute = vi.fn(async () => "result");
    const d = deps();
    const result = await runAttempt("   ", execute, d);
    expect(result).toEqual({ status: "blank" });
    expect(execute).not.toHaveBeenCalled();
    expect(d.recover).not.toHaveBeenCalled();
  });

  it("returns the value on a normal run", async () => {
    const result = await runAttempt("SELECT 1", async () => 42, deps());
    expect(result).toEqual({ status: "ok", value: 42 });
  });

  it("reports an engine crash after recovery as 'engine restarted: <reason>'", async () => {
    const d = deps();
    const result = await runAttempt(
      "SELECT 1",
      async () => {
        throw new WorkerRpcError("worker crashed or failed to load");
      },
      d,
    );
    expect(d.recover).toHaveBeenCalledWith(expect.any(WorkerRpcError), "crash");
    expect(result).toEqual({
      status: "failed",
      error: new Error("engine restarted: worker crashed or failed to load"),
    });
  });

  it("reports a learner Stop as 'Query stopped' and tells recovery the reason is stop", async () => {
    const d = deps();
    const result = await runAttempt(
      "SELECT 1",
      async () => {
        throw new WorkerRpcError("the query was stopped");
      },
      d,
    );
    expect(d.recover).toHaveBeenCalledWith(expect.any(WorkerRpcError), "stop");
    expect(result).toEqual({ status: "failed", error: new Error("Query stopped") });
  });

  it("reports a failed recovery as 'engine failed: <reason>'", async () => {
    const d = deps();
    d.recover.mockResolvedValue(false);
    const result = await runAttempt(
      "SELECT 1",
      async () => {
        throw new WorkerRpcError("worker is stuck");
      },
      d,
    );
    expect(result).toEqual({
      status: "failed",
      error: new Error("engine failed: worker is stuck"),
    });
  });

  it("routes a non-engine failure through onFatal and keeps the error", async () => {
    const d = deps();
    const result = await runAttempt(
      "SELECT 1",
      async () => {
        throw new Error("boom");
      },
      d,
    );
    expect(d.onFatal).toHaveBeenCalledOnce();
    expect(d.recover).not.toHaveBeenCalled();
    expect(result).toEqual({ status: "failed", error: new Error("boom") });
  });
});

describe("resolveRunAttempt", () => {
  it("returns undefined only for a blank query", () => {
    expect(resolveRunAttempt({ status: "blank" })).toBeUndefined();
  });

  it("throws the recovered engine failure", () => {
    const error = new Error("engine restarted: worker crashed or failed to load");
    expect(() => resolveRunAttempt({ status: "failed", error })).toThrow(error);
  });

  it("returns the outcome on a successful run", () => {
    const outcome = okOutcome({ columns: ["id"], rows: [[1]] });
    expect(resolveRunAttempt({ status: "ok", value: outcome })).toEqual(outcome);
  });

  it("throws when a non-blank run produced no outcome", () => {
    expect(() => resolveRunAttempt({ status: "ok", value: undefined })).toThrow(
      "engine returned no outcome",
    );
  });
});

describe("gradedAttempt", () => {
  it("rejects empty SQL with the blank-query message", async () => {
    const check = vi.fn(async () => ({ outcome: okOutcome({ columns: [], rows: [] }) }));
    await expect(gradedAttempt("  ", check, deps())).rejects.toThrow("blank query — nothing to run");
    expect(check).not.toHaveBeenCalled();
  });

  it("propagates the recovered engine failure instead of the blank-query message", async () => {
    const d = deps();
    const check = vi.fn(async () => {
      throw new WorkerRpcError("no reply from the worker within 120000ms — the worker is stuck");
    });
    const error = await gradedAttempt("SELECT 1", check, d).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/^engine restarted: /);
    expect((error as Error).message).not.toContain("blank query");
  });

  it("a command run/check reply carries the engine failure as ok:false", async () => {
    const d = deps();
    const check = vi.fn(async () => {
      throw new WorkerRpcError("worker crashed or failed to load");
    });
    const handle = {
      runGraded: (sql: string) => gradedAttempt(sql, check, d),
      setProblem: vi.fn(),
      reset: vi.fn(async () => {}),
    };

    const reply = await handleCommand({ id: "1", op: "check", sql: "SELECT 1" }, { handle });
    expect(reply).toEqual({
      id: "1",
      ok: false,
      op: "check",
      error: "engine restarted: worker crashed or failed to load",
    });
  });

  it("a command run with empty SQL still gets the blank-query message", async () => {
    const d = deps();
    const check = vi.fn(async () => ({ outcome: okOutcome({ columns: [], rows: [] }) }));
    const handle = {
      runGraded: (sql: string) => gradedAttempt(sql, check, d),
      setProblem: vi.fn(),
      reset: vi.fn(async () => {}),
    };

    const reply = await handleCommand({ id: "1", op: "run", sql: "   " }, { handle });
    expect(reply).toEqual({ id: "1", ok: false, op: "run", error: "blank query — nothing to run" });
    expect(check).not.toHaveBeenCalled();
  });
});
