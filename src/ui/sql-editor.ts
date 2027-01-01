import { highlightSql } from "../bench-kit/highlight";
import { attachEditorKeys } from "./editor-keys";

export type EditorChangeOrigin = "edit" | "programmatic" | "restore";

export interface SqlEditor {
  readonly value: string;
  readonly baseline: string;
  readonly modified: boolean;
  setValue(value: string, options?: { clearCaret?: boolean }): void;
  /** Empty the editor for a new query, keeping the current baseline. */
  clear(): void;
  /** Replace the text as a user edit, keeping the current baseline. */
  replaceText(value: string): void;
  restoreDraft(value: string): void;
  refreshHighlight(): void;
  insertIdentifier(identifier: string): void;
  onChange(listener: (origin: EditorChangeOrigin) => void): () => void;
}

export function createSqlEditor(
  editor: HTMLTextAreaElement,
  highlightLayer: HTMLElement,
  highlightCode: HTMLElement,
): SqlEditor {
  const scope = editor.getRootNode() as Document | ShadowRoot;
  let baseline = editor.value;
  let isModified = false;
  const changeListeners = new Set<(origin: EditorChangeOrigin) => void>();

  function syncModified(): void {
    isModified = editor.value !== baseline;
  }

  function emitChange(origin: EditorChangeOrigin): void {
    for (const listener of changeListeners) listener(origin);
  }

  function refreshHighlight(): void {
    highlightCode.replaceChildren(
      ...highlightSql(editor.value).map((token) => {
        const span = document.createElement("span");
        span.className = `tok-${token.kind}`;
        span.textContent = token.text;
        return span;
      }),
      // The textarea reserves one line past a trailing newline; match it
      // so vertical scroll and caret position never drift apart.
      document.createTextNode("\n"),
    );
    highlightLayer.scrollTop = editor.scrollTop;
  }

  editor.addEventListener("input", refreshHighlight);
  editor.addEventListener("input", () => {
    syncModified();
    emitChange("edit");
  });
  editor.addEventListener("scroll", () => {
    highlightLayer.scrollTop = editor.scrollTop;
    highlightLayer.scrollLeft = editor.scrollLeft;
  });

  let caret: { start: number; end: number; len: number } | null = null;

  function rememberCaret(): void {
    if (scope.activeElement === editor) {
      caret = {
        start: editor.selectionStart ?? 0,
        end: editor.selectionEnd ?? 0,
        len: editor.value.length,
      };
    }
  }
  for (const event of ["keyup", "mouseup", "touchend", "input", "focus"] as const) {
    editor.addEventListener(event, rememberCaret);
  }

  attachEditorKeys(editor, () => {
    caret = {
      start: editor.selectionStart ?? 0,
      end: editor.selectionEnd ?? 0,
      len: editor.value.length,
    };
    refreshHighlight();
  });

  function insertIdentifier(identifier: string): void {
    const value = editor.value;
    const tracked = caret && caret.len === value.length ? caret : null;
    const { start, end } = tracked ?? { start: value.length, end: value.length };
    const charBefore = value[start - 1] ?? "";
    const charAfter = value[end] ?? "";
    const padBefore = /[\w"'\]);]/.test(charBefore) ? " " : "";
    const padAfter = /[\w"']/.test(charAfter) ? " " : "";

    const inserted = `${padBefore}${identifier}${padAfter}`;
    editor.setRangeText(inserted, start, end, "end");
    const newCaret = start + inserted.length;
    caret = { start: newCaret, end: newCaret, len: editor.value.length };
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(newCaret, newCaret);
    refreshHighlight(); // setRangeText doesn't fire input
    syncModified();
    emitChange("edit");
  }

  return {
    get value() {
      return editor.value;
    },
    get baseline() {
      return baseline;
    },
    get modified() {
      return isModified && editor.value.trim().length > 0;
    },
    setValue(value, options) {
      editor.value = value;
      baseline = value;
      isModified = false;
      if (options?.clearCaret) caret = null;
      refreshHighlight();
      emitChange("programmatic");
    },
    clear() {
      editor.value = "";
      refreshHighlight();
      syncModified();
      emitChange("programmatic");
    },
    replaceText(value) {
      const scrollTop = editor.scrollTop;
      const scrollLeft = editor.scrollLeft;
      editor.value = value;
      syncModified();
      editor.scrollTop = scrollTop;
      editor.scrollLeft = scrollLeft;
      refreshHighlight();
      emitChange("edit");
    },
    restoreDraft(value) {
      editor.value = value;
      syncModified();
      refreshHighlight();
      emitChange("restore");
    },
    refreshHighlight,
    insertIdentifier,
    onChange(listener) {
      changeListeners.add(listener);
      return () => {
        changeListeners.delete(listener);
      };
    },
  };
}
