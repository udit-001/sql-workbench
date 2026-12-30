/**
 * Editor keyboard behavior: Tab inserts two spaces instead of moving focus,
 * Shift+Tab outdents the current line, and Escape then Tab still lets
 * keyboard users leave the editor.
 */
export interface IndentEdit {
  value: string;
  start: number;
  end: number;
}

const INDENT = "  ";

/** Insert two spaces at the selection, replacing any selected text. */
export function insertIndent(value: string, start: number, end: number): IndentEdit {
  const caret = start + INDENT.length;
  return {
    value: value.slice(0, start) + INDENT + value.slice(end),
    start: caret,
    end: caret,
  };
}

/** Outdent the line containing `position`: remove up to two leading spaces
    (or one leading tab). Position outside any indent is a no-op. */
export function outdentLine(value: string, position: number): IndentEdit {
  const lineStart = value.lastIndexOf("\n", position - 1) + 1;
  const nextBreak = value.indexOf("\n", position);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const line = value.slice(lineStart, lineEnd);
  let remove = 0;
  if (line.startsWith("\t")) remove = 1;
  else if (line.startsWith("  ")) remove = 2;
  else if (line.startsWith(" ")) remove = 1;
  if (remove === 0) return { value, start: position, end: position };
  const start = Math.max(lineStart, position - remove);
  return {
    value: value.slice(0, lineStart) + line.slice(remove) + value.slice(lineEnd),
    start,
    end: start,
  };
}

/** Wire Tab, Shift+Tab, and Escape-then-Tab on a textarea editor. */
export function attachEditorKeys(editor: HTMLTextAreaElement, onChange: () => void): void {
  let escapeThenTab = false;

  editor.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      escapeThenTab = true;
      return;
    }
    if (event.key !== "Tab") {
      escapeThenTab = false;
      return;
    }
    if (escapeThenTab) {
      escapeThenTab = false;
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    event.preventDefault();
    const edit = event.shiftKey
      ? outdentLine(editor.value, editor.selectionStart ?? 0)
      : insertIndent(editor.value, editor.selectionStart ?? 0, editor.selectionEnd ?? 0);
    editor.value = edit.value;
    editor.setSelectionRange(edit.start, edit.end);
    onChange();
  });

  editor.addEventListener("blur", () => {
    escapeThenTab = false;
  });
}
