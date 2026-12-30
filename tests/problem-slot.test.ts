import { afterEach, describe, expect, it, vi } from "vitest";
import type { Problem } from "../src/bench-kit/problem";
import { createProblemSlot } from "../src/ui/problem-slot";

function fakeElement() {
  return { textContent: "", hidden: false };
}

function setup(options: {
  test?: string;
  prompt?: string;
  title?: string;
  concept?: string;
  starter?: string;
} = {}) {
  const setProblem = vi.fn();
  const editor = { setValue: vi.fn() };
  const showBootError = vi.fn();
  const promptElement = fakeElement();
  const checkButton = { hidden: false };
  const checkHint = { hidden: false };
  const slot = createProblemSlot({
    bench: { setProblem },
    promptElement: promptElement as unknown as HTMLElement,
    checkButton: checkButton as unknown as HTMLButtonElement,
    checkHint: checkHint as unknown as HTMLElement,
    editor,
    showBootError,
    ...options,
  });
  return { slot, setProblem, editor, showBootError, promptElement, checkButton, checkHint };
}

describe("problem slot", () => {
  afterEach(() => vi.restoreAllMocks());

  it("parses the initial problem and shows its prompt without prefilling the editor", () => {
    const ctx = setup({ test: '[["Ada", 2]]', prompt: "Count rows", starter: "SELECT 1" });
    expect(ctx.setProblem).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: "Count rows",
        starter: "SELECT 1",
        test: { rows: [["Ada", 2]] },
      }),
    );
    expect(ctx.promptElement.textContent).toBe("Count rows");
    expect(ctx.promptElement.hidden).toBe(false);
    expect(ctx.checkButton.hidden).toBe(false);
    expect(ctx.checkHint.hidden).toBe(false);
    expect(ctx.editor.setValue).not.toHaveBeenCalled();
    expect(ctx.slot.current()).toEqual(
      expect.objectContaining({ prompt: "Count rows", test: { rows: [["Ada", 2]] } }),
    );
  });

  it("swaps the problem and clears the prompt, verdict, and editor on null", () => {
    const ctx = setup();
    const next: Problem = {
      prompt: "One row",
      starter: "SELECT 1 AS one",
      test: { rows: [[1]] },
    };
    ctx.slot.set(next);
    expect(ctx.setProblem).toHaveBeenLastCalledWith(next);
    expect(ctx.promptElement.textContent).toBe("One row");
    expect(ctx.promptElement.hidden).toBe(false);
    expect(ctx.checkButton.hidden).toBe(false);
    expect(ctx.checkHint.hidden).toBe(false);
    expect(ctx.editor.setValue).toHaveBeenLastCalledWith("SELECT 1 AS one");

    ctx.slot.set(null);
    expect(ctx.setProblem).toHaveBeenLastCalledWith(null);
    expect(ctx.promptElement.textContent).toBe("");
    expect(ctx.promptElement.hidden).toBe(true);
    expect(ctx.checkButton.hidden).toBe(true);
    expect(ctx.checkHint.hidden).toBe(true);
    expect(ctx.editor.setValue).toHaveBeenLastCalledWith("");
    expect(ctx.slot.current()).toBeNull();
  });

  it("keeps the Check control and its shortcut hint hidden without a problem", () => {
    const ctx = setup();
    expect(ctx.checkButton.hidden).toBe(true);
    expect(ctx.checkHint.hidden).toBe(true);
  });

  it("reports a malformed test as a boot error and keeps no problem", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctx = setup({ test: "not json" });
    expect(error).toHaveBeenCalled();
    expect(ctx.showBootError).toHaveBeenCalledWith(expect.stringContaining('"test" attribute'));
    expect(ctx.setProblem).not.toHaveBeenCalled();
    expect(ctx.checkHint.hidden).toBe(true);
    expect(ctx.slot.current()).toBeNull();
  });
});
