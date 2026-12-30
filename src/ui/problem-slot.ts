import type { Bench } from "../bench-kit/bench";
import { parseProblem, type Problem } from "../bench-kit/problem";
import type { SqlEditor } from "./sql-editor";

export interface ProblemSlotOptions {
  bench: Pick<Bench, "setProblem">;
  promptElement: HTMLElement;
  checkButton: HTMLButtonElement;
  checkHint: HTMLElement;
  editor: Pick<SqlEditor, "setValue">;
  showBootError(message: string): void;
  test?: string | undefined;
  prompt?: string | undefined;
  title?: string | undefined;
  concept?: string | undefined;
  starter?: string | undefined;
}

export interface ProblemSlot {
  current(): Problem | null;
  set(next: Problem | null): void;
}

export function createProblemSlot(options: ProblemSlotOptions): ProblemSlot {
  let problem: Problem | null = null;

  if (options.test) {
    try {
      problem = parseProblem({
        prompt: options.prompt,
        title: options.title,
        concept: options.concept,
        test: options.test,
        starter: options.starter,
      });
    } catch (err) {
      console.error("[sql-workbench]", err);
      options.showBootError((err as Error).message);
    }
  }

  function showCheck(visible: boolean): void {
    options.checkButton.hidden = !visible;
    options.checkHint.hidden = !visible;
  }

  function set(next: Problem | null): void {
    problem = next;
    options.bench.setProblem(next);
    const promptEl = options.promptElement;
    promptEl.textContent = next?.prompt ?? "";
    promptEl.hidden = !next?.prompt;
    showCheck(next !== null);
    options.editor.setValue(next?.starter ?? "");
  }

  if (problem) {
    options.bench.setProblem(problem);
    options.promptElement.textContent = problem.prompt ?? "";
    options.promptElement.hidden = !problem.prompt;
  }
  showCheck(problem !== null);

  return {
    current: () => problem,
    set,
  };
}
