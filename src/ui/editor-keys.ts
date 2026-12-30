/**
 * Edits go through document.execCommand("insertText") on a selected range so
 * the browser keeps its undo/redo stack.
 */
export interface IndentEdit {
  value: string;
  start: number;
  end: number;
}

const INDENT = "  ";

function lineStartOf(value: string, position: number): number {
  return value.lastIndexOf("\n", position - 1) + 1;
}

function spansLines(value: string, start: number, end: number): boolean {
  return start !== end && lineStartOf(value, start) !== lineStartOf(value, end);
}

function selectedLineStarts(value: string, start: number, end: number): number[] {
  const first = lineStartOf(value, start);
  if (!spansLines(value, start, end)) return [first];
  let last = lineStartOf(value, end);
  if (end === last) last = lineStartOf(value, end - 1);
  const starts: number[] = [];
  let lineStart = first;
  while (lineStart <= last) {
    starts.push(lineStart);
    const breakAt = value.indexOf("\n", lineStart);
    if (breakAt === -1) break;
    lineStart = breakAt + 1;
  }
  return starts;
}

function indentWidthAt(value: string, lineStart: number): number {
  if (value.charAt(lineStart) === "\t") return 1;
  if (value.charAt(lineStart) === " " && value.charAt(lineStart + 1) === " ") return 2;
  if (value.charAt(lineStart) === " ") return 1;
  return 0;
}

function mapPosition(
  position: number,
  removals: Array<{ start: number; remove: number }>,
): number {
  let delta = 0;
  let mapped = position;
  for (const { start, remove } of removals) {
    if (position < start) break;
    if (position <= start + remove) return start - delta;
    delta += remove;
    mapped = position - delta;
  }
  return mapped;
}

/** Insert two spaces at the selection start without deleting selected text,
    or indent every line in a multi-line selection by two spaces. */
export function insertIndent(value: string, start: number, end: number): IndentEdit {
  if (!spansLines(value, start, end)) {
    return {
      value: value.slice(0, start) + INDENT + value.slice(start),
      start: start + INDENT.length,
      end: end + INDENT.length,
    };
  }
  const starts = selectedLineStarts(value, start, end);
  let result = "";
  let cursor = 0;
  for (const lineStart of starts) {
    result += value.slice(cursor, lineStart) + INDENT;
    cursor = lineStart;
  }
  result += value.slice(cursor);
  return {
    value: result,
    start: start + INDENT.length,
    end: end + INDENT.length * starts.length,
  };
}

/** Outdent every selected line (up to two leading spaces or one leading tab
    each); a collapsed caret outdents the line it sits on. Position outside
    any indent is a no-op. */
export function outdentLine(value: string, position: number, end = position): IndentEdit {
  const starts = selectedLineStarts(value, position, end);
  const removals: Array<{ start: number; remove: number }> = [];
  let result = "";
  let cursor = 0;
  for (const lineStart of starts) {
    const remove = indentWidthAt(value, lineStart);
    if (remove === 0) continue;
    result += value.slice(cursor, lineStart);
    cursor = lineStart + remove;
    removals.push({ start: lineStart, remove });
  }
  if (removals.length === 0) return { value, start: position, end };
  result += value.slice(cursor);
  return {
    value: result,
    start: mapPosition(position, removals),
    end: mapPosition(end, removals),
  };
}

function changedRange(
  oldValue: string,
  newValue: string,
): { start: number; end: number; text: string } | null {
  if (oldValue === newValue) return null;
  const minLength = Math.min(oldValue.length, newValue.length);
  let prefix = 0;
  while (prefix < minLength && oldValue.charAt(prefix) === newValue.charAt(prefix)) prefix++;
  let suffix = 0;
  while (
    suffix < minLength - prefix &&
    oldValue.charAt(oldValue.length - 1 - suffix) ===
      newValue.charAt(newValue.length - 1 - suffix)
  ) {
    suffix++;
  }
  return {
    start: prefix,
    end: oldValue.length - suffix,
    text: newValue.slice(prefix, newValue.length - suffix),
  };
}

function applyEdit(editor: HTMLTextAreaElement, edit: IndentEdit): void {
  const change = changedRange(editor.value, edit.value);
  if (!change) {
    editor.setSelectionRange(edit.start, edit.end);
    return;
  }
  editor.setSelectionRange(change.start, change.end);
  const doc = editor.ownerDocument ?? (typeof document === "undefined" ? null : document);
  let applied = false;
  if (doc && typeof doc.execCommand === "function") {
    try {
      applied = doc.execCommand("insertText", false, change.text);
    } catch {
      applied = false;
    }
  }
  if (!applied) editor.setRangeText(change.text, change.start, change.end, "preserve");
  editor.setSelectionRange(edit.start, edit.end);
  if (!applied) editor.dispatchEvent(new Event("input", { bubbles: true }));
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
    const start = editor.selectionStart ?? 0;
    const end = editor.selectionEnd ?? start;
    const edit = event.shiftKey
      ? outdentLine(editor.value, start, end)
      : insertIndent(editor.value, start, end);
    applyEdit(editor, edit);
    onChange();
  });

  editor.addEventListener("blur", () => {
    escapeThenTab = false;
  });
}
