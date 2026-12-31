import type { SqlEditor } from "./sql-editor";

export interface QueryControlsOptions {
  host: HTMLElement;
  editor: SqlEditor;
  runButton: HTMLButtonElement;
  checkButton: HTMLButtonElement;
  stopButton: HTMLButtonElement;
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
  const { host, editor, runButton, checkButton, stopButton } = options;

  function onRunClick(): void {
    if (runButton.disabled) return;
    options.run(editor.value);
  }
  function onCheckClick(): void {
    if (!checkButton.disabled) options.check(editor.value);
  }
  function onKeydown(event: KeyboardEvent): void {
    if (!((event.ctrlKey || event.metaKey) && event.key === "Enter")) return;
    if (options.isModalOpen()) return;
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
  stopButton.addEventListener("click", options.stop);
  host.addEventListener("keydown", onKeydown);

  return {
    dispose() {
      runButton.removeEventListener("click", onRunClick);
      checkButton.removeEventListener("click", onCheckClick);
      stopButton.removeEventListener("click", options.stop);
      host.removeEventListener("keydown", onKeydown);
    },
  };
}
