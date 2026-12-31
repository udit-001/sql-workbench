import { describe, expect, it, vi } from "vitest";
import type { Bench, CheckResult } from "../src/bench-kit/bench";
import { okOutcome } from "../src/bench-kit/fake-engine";
import type { UiFeedback } from "../src/ui/dom-ui";
import { createQueryController, type QueryControllerOptions } from "../src/app/query-controller";

function setup() {
  const outcome = okOutcome({ columns: ["one"], rows: [[1]], ms: 2 });
  const checkResult: CheckResult = { outcome, verdict: { outcome: "pass" } };
  const problem = { prompt: "One", test: { rows: [[1]] } };
  const bench = {
    submit: vi.fn(async () => outcome),
    check: vi.fn(async () => checkResult),
  };
  const ui: UiFeedback = {
    setStatus: vi.fn(),
    showStopped: vi.fn(),
    showBootError: vi.fn(),
    clearResults: vi.fn(),
  };
  const attempts = { run: vi.fn(async () => {}), check: vi.fn(async () => {}) };
  const engine = {
    dead: false,
    stop: vi.fn(),
  };
  const refreshSchema = vi.fn(async () => {});
  const showResultsAfterCompletion = vi.fn();
  const recoverEngine = vi.fn(async () => {});
  const problemSlot = {
    current: vi.fn(() => problem),
    set: vi.fn(),
  };
  const controller = createQueryController({
    engine: engine as unknown as QueryControllerOptions["engine"],
    bench: bench as unknown as Bench,
    ui,
    problem: problemSlot,
    attempts: attempts as unknown as QueryControllerOptions["attempts"],
    schema: { refresh: refreshSchema },
    views: { showResultsAfterCompletion },
    recoverEngine,
  });
  return {
    controller,
    outcome,
    checkResult,
    problem,
    bench,
    ui,
    attempts,
    engine,
    problemSlot,
    refreshSchema,
    showResultsAfterCompletion,
    recoverEngine,
  };
}

describe("query controller", () => {
  it("returns undefined for a blank run without touching bench or journal", async () => {
    const ctx = setup();
    const result = await ctx.controller.run("   ");
    expect(result).toBeUndefined();
    expect(ctx.bench.submit).not.toHaveBeenCalled();
    expect(ctx.attempts.run).not.toHaveBeenCalled();
    expect(ctx.showResultsAfterCompletion).not.toHaveBeenCalled();
  });

  it("runs SQL, shows results, journals it, and marks agent attribution", async () => {
    const ctx = setup();
    const result = await ctx.controller.run("SELECT 1", "agent");
    expect(result).toBe(ctx.outcome);
    expect(ctx.bench.submit).toHaveBeenCalledWith("SELECT 1");
    expect(ctx.showResultsAfterCompletion).toHaveBeenCalledOnce();
    expect(ctx.attempts.run).toHaveBeenCalledWith("SELECT 1", ctx.outcome, "agent");
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("Agent run — see the result above");
    expect(ctx.refreshSchema).not.toHaveBeenCalled();
  });

  it("refreshes schema only for mutating SQL", async () => {
    const ctx = setup();
    await ctx.controller.run("SELECT 1");
    expect(ctx.refreshSchema).not.toHaveBeenCalled();
    await ctx.controller.run("CREATE TABLE scratch (x)");
    expect(ctx.refreshSchema).toHaveBeenCalledOnce();
  });

  it("grades with the current problem and journals the check outcome", async () => {
    const ctx = setup();
    const result = await ctx.controller.runGraded("SELECT 1", "learner");
    expect(result).toBe(ctx.checkResult);
    expect(ctx.attempts.check).toHaveBeenCalledWith(
      "SELECT 1",
      ctx.checkResult.outcome,
      ctx.problem,
      ctx.checkResult.verdict,
      "learner",
    );
  });

  it("stops the engine and routes stop recovery through the injected recovery", () => {
    const ctx = setup();
    ctx.controller.stop();
    expect(ctx.engine.stop).toHaveBeenCalledOnce();
    expect(ctx.ui.showStopped).toHaveBeenCalledOnce();
    expect(ctx.recoverEngine).toHaveBeenCalledWith("stop");
  });
});
