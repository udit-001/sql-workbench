import { tidyErrorStatus, tidySql } from "../bench-kit/sql-format";
import type { SqlEditor } from "./sql-editor";

export interface TidyControlOptions {
  button: HTMLButtonElement;
  label: HTMLElement;
  note: HTMLElement;
  editor: SqlEditor;
}

export interface TidyControl {
  dispose(): void;
}

const LABEL = "Tidy SQL";
const UNDO_LABEL = "Undo tidy";
const TITLE = "Put each part of the query on its own line and uppercase keywords. Does not run the query.";
const UNDO_TITLE = "Restore the query text from before you tidied it.";

export function createTidyControl(options: TidyControlOptions): TidyControl {
  const { button, label, note, editor } = options;
  let undoValue: string | null = null;

  function setNote(message: string): void {
    note.textContent = message;
    note.title = message;
  }

  function render(): void {
    const undoable = undoValue !== null;
    label.textContent = undoable ? UNDO_LABEL : LABEL;
    button.title = undoable ? UNDO_TITLE : TITLE;
    button.disabled = !undoable && editor.value.trim().length === 0;
  }

  function undo(): void {
    if (undoValue === null) return;
    const previous = undoValue;
    undoValue = null;
    editor.replaceText(previous);
    setNote("Restored your query");
  }

  function tidy(): void {
    if (editor.value.trim().length === 0) return;
    try {
      const result = tidySql(editor.value);
      if (!result.changed) {
        setNote("SQL is already tidy");
        return;
      }
      const previous = editor.value;
      editor.replaceText(result.sql);
      undoValue = previous;
      setNote("Tidied SQL");
      render();
    } catch (error) {
      setNote(tidyErrorStatus(error));
    }
  }

  function onClick(): void {
    if (undoValue !== null) undo();
    else tidy();
  }

  const unsubscribe = editor.onChange(() => {
    undoValue = null;
    setNote("");
    render();
  });

  button.addEventListener("click", onClick);
  render();

  return {
    dispose() {
      button.removeEventListener("click", onClick);
      unsubscribe();
    },
  };
}
