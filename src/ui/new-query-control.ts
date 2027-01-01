import type { SqlEditor } from "./sql-editor";

export interface NewQueryControlOptions {
  button: HTMLButtonElement;
  editor: Pick<SqlEditor, "value" | "clear" | "onChange">;
  hasResults(): boolean;
  clearResults(): void;
  clearVerdict(): void;
  setStatus(text: string): void;
  focusEditor(): void;
}

export interface NewQueryControl {
  sync(): void;
  dispose(): void;
}

const STATUS = "Ready for a new query";

export function createNewQueryControl(options: NewQueryControlOptions): NewQueryControl {
  const { button, editor } = options;

  function sync(): void {
    button.disabled = editor.value.trim().length === 0 && !options.hasResults();
  }

  function onClick(): void {
    if (button.disabled) return;
    editor.clear();
    options.clearResults();
    options.clearVerdict();
    options.setStatus(STATUS);
    options.focusEditor();
    sync();
  }

  const unsubscribe = editor.onChange(sync);
  button.addEventListener("click", onClick);
  sync();

  return {
    sync,
    dispose() {
      button.removeEventListener("click", onClick);
      unsubscribe();
    },
  };
}
