import type { SqlEditor } from "./sql-editor";

export interface QueryControlsOptions {
  host: HTMLElement;
  editor: SqlEditor;
  runButton: HTMLButtonElement;
  checkButton: HTMLButtonElement;
  activeAction(): "run" | "check" | null;
  isModalOpen(): boolean;
  hasProblem(): boolean;
  run(sql: string): void;
  check(sql: string): void;
  stop(): void;
}

export interface QueryControls {
  dispose(): void;
}

export function createQueryControls(options: QueryControlsOptions): QueryControls {
  const { host, editor, runButton, checkButton } = options;

  function onRunClick(): void {
    if (options.activeAction() === "run") {
      options.stop();
      return;
    }
    if (runButton.disabled) return;
    options.run(editor.value);
  }
  function onCheckClick(): void {
    if (options.activeAction() === "check") {
      options.stop();
      return;
    }
    if (!checkButton.disabled) options.check(editor.value);
  }
  function onKeydown(event: KeyboardEvent): void {
    if (!((event.ctrlKey || event.metaKey) && event.key === "Enter")) return;
    if (options.isModalOpen() || options.activeAction() !== null) return;
    if (event.shiftKey) {
      if (!options.hasProblem() || checkButton.disabled) return;
      event.preventDefault();
      options.check(editor.value);
      return;
    }
    if (runButton.disabled) return;
    event.preventDefault();
    options.run(editor.value);
  }

  runButton.addEventListener("click", onRunClick);
  checkButton.addEventListener("click", onCheckClick);
  host.addEventListener("keydown", onKeydown);

  return {
    dispose() {
      runButton.removeEventListener("click", onRunClick);
      checkButton.removeEventListener("click", onCheckClick);
      host.removeEventListener("keydown", onKeydown);
    },
  };
}
