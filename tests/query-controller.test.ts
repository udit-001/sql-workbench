import { describe, expect, it, vi } from "vitest";
import type { Bench, CheckResult } from "../src/bench-kit/bench";
import { okOutcome } from "../src/bench-kit/fake-engine";
import { createQueryController, type QueryControllerOptions } from "../src/app/query-controller";

function fakeTarget() {
  return {
    disabled: false,
    addEventListener: vi.fn(),
  };
}

function setup() {
  const outcome = okOutcome({ columns: ["one"], rows: [[1]], ms: 2 });
  const checkResult: CheckResult = { outcome, verdict: { outcome: "pass" } };
  const problem = { prompt: "One", test: { rows: [[1]] } };
  const bench = {
    submit: vi.fn(async () => outcome),
    check: vi.fn(async () => checkResult),
  };
  const ui = {
    setBlocked: vi.fn(),
    setStatus: vi.fn(),
    showStopped: vi.fn(),
    showBootError: vi.fn(),
  };
  const attempts = { run: vi.fn(async () => {}), check: vi.fn(async () => {}) };
  const engine = {
    dead: false,
    isDisposed: false,
    respawn: vi.fn(function (this: { dead: boolean }) {
      this.dead = false;
    }),
    stop: vi.fn(),
    load: vi.fn(async () => {}),
  };
  const host = fakeTarget();
  const runButton = fakeTarget();
  const checkButton = fakeTarget();
  const stopButton = fakeTarget();
  const refreshSchema = vi.fn(async () => {});
  const isModalOpen = vi.fn(() => false);
  const showResultsAfterCompletion = vi.fn();
  const recoverEngine = vi.fn(async () => {});
  const problemSlot = {
    current: vi.fn(() => problem),
    set: vi.fn(),
  };
  const controller = createQueryController({
    host: host as unknown as HTMLElement,
    engine: engine as unknown as QueryControllerOptions["engine"],
    bench: bench as unknown as Bench,
    ui,
    editor: { value: "SELECT 1" } as QueryControllerOptions["editor"],
    problem: problemSlot,
    attempts: attempts as unknown as QueryControllerOptions["attempts"],
    schema: { refresh: refreshSchema },
    imports: { isModalOpen },
    views: { showResultsAfterCompletion },
    recoverEngine,
    runButton: runButton as unknown as HTMLButtonElement,
    checkButton: checkButton as unknown as HTMLButtonElement,
    stopButton: stopButton as unknown as HTMLButtonElement,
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
    isModalOpen,
    showResultsAfterCompletion,
    recoverEngine,
    host,
    runButton,
    checkButton,
    stopButton,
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

  it("stops the engine and routes stop recovery through the injected recovery", async () => {
    const ctx = setup();
    const stopClick = ctx.stopButton.addEventListener.mock.calls.find(
      ([type]) => type === "click",
    )?.[1] as (() => void) | undefined;
    stopClick?.();
    await Promise.resolve();
    expect(ctx.engine.stop).toHaveBeenCalledOnce();
    expect(ctx.ui.showStopped).toHaveBeenCalledOnce();
    expect(ctx.recoverEngine).toHaveBeenCalledWith("stop");
  });

  it("routes keyboard run and check through the same attempt path", async () => {
    const ctx = setup();
    const keydown = ctx.host.addEventListener.mock.calls.find(([type]) => type === "keydown")?.[1] as
      | ((event: KeyboardEvent) => void)
      | undefined;
    expect(keydown).toBeTypeOf("function");
    const event = {
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      key: "Enter",
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent;
    keydown?.(event);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.bench.submit).toHaveBeenCalledWith("SELECT 1");
    expect(event.preventDefault).toHaveBeenCalled();
  });
});
