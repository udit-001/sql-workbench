import { describe, expect, it, vi } from "vitest";
import { attachEditorKeys, insertIndent, outdentLine } from "../src/ui/editor-keys";

type Listener = (event: unknown) => void;

class FakeEditor {
  value = "";
  selectionStart = 0;
  selectionEnd = 0;
  inputEvents = 0;
  readonly ownerDocument = {
    execCommand: vi.fn((command: string, _showUI: boolean, text: string) => {
      if (command !== "insertText") return false;
      const start = this.selectionStart;
      const end = this.selectionEnd;
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
      this.selectionStart = start + text.length;
      this.selectionEnd = this.selectionStart;
      this.fire("input");
      return true;
    }),
  };
  private readonly listeners = new Map<string, Listener[]>();

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  setSelectionRange(start: number, end: number): void {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  setRangeText(text: string, start: number, end: number, _selectMode?: string): void {
    this.value = this.value.slice(0, start) + text + this.value.slice(end);
    this.selectionStart = start + text.length;
    this.selectionEnd = this.selectionStart;
  }

  dispatchEvent(event: { type?: string }): boolean {
    this.fire(event.type ?? "");
    return true;
  }

  dispatch(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  private fire(type: string): void {
    if (type === "input") this.inputEvents++;
    for (const listener of this.listeners.get(type) ?? []) listener({ type });
  }
}

function key(name: string, init: Partial<KeyboardEvent> = {}) {
  return {
    key: name,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    preventDefault: vi.fn(),
    ...init,
  };
}

function setupEditor(value = "", start = 0, end = start) {
  const editor = new FakeEditor();
  editor.value = value;
  editor.selectionStart = start;
  editor.selectionEnd = end;
  const onChange = vi.fn();
  attachEditorKeys(editor as unknown as HTMLTextAreaElement, onChange);
  return { editor, onChange };
}

describe("insertIndent", () => {
  it("inserts two spaces at a collapsed caret", () => {
    expect(insertIndent("ab", 1, 1)).toEqual({ value: "a  b", start: 3, end: 3 });
  });

  it("inserts two spaces at the selection start without deleting selected text", () => {
    expect(insertIndent("abcdef", 2, 4)).toEqual({ value: "ab  cdef", start: 4, end: 6 });
  });

  it("indents every line in a multi-line selection and keeps them selected", () => {
    expect(insertIndent("SELECT 1\nFROM t", 0, 15)).toEqual({
      value: "  SELECT 1\n  FROM t",
      start: 2,
      end: 19,
    });
  });

  it("keeps the selection offsets correct for a partial multi-line selection", () => {
    expect(insertIndent("a\nb", 0, 3)).toEqual({ value: "  a\n  b", start: 2, end: 7 });
  });
});

describe("outdentLine", () => {
  it("removes two leading spaces from the line containing the caret", () => {
    expect(outdentLine("  SELECT 1", 4)).toEqual({ value: "SELECT 1", start: 2, end: 2 });
  });

  it("outdents the current line on a multi-line value", () => {
    expect(outdentLine("SELECT 1\n    FROM t\nWHERE x", 12)).toEqual({
      value: "SELECT 1\n  FROM t\nWHERE x",
      start: 10,
      end: 10,
    });
  });

  it("removes one leading space or one tab", () => {
    expect(outdentLine(" SELECT 1", 3)).toEqual({ value: "SELECT 1", start: 2, end: 2 });
    expect(outdentLine("\tSELECT 1", 2)).toEqual({ value: "SELECT 1", start: 1, end: 1 });
  });

  it("is a no-op when the line has no leading indent", () => {
    expect(outdentLine("SELECT 1", 3)).toEqual({ value: "SELECT 1", start: 3, end: 3 });
  });

  it("outdents every line in a multi-line selection and keeps the text selected", () => {
    expect(outdentLine("  ONE\n  TWO", 2, 11)).toEqual({ value: "ONE\nTWO", start: 0, end: 7 });
  });

  it("outdents a within-line selection without deleting selected text", () => {
    expect(outdentLine("  SELECT 1", 4, 10)).toEqual({ value: "SELECT 1", start: 2, end: 8 });
  });
});

describe("attachEditorKeys", () => {
  it("inserts two spaces on Tab instead of moving focus", () => {
    const { editor, onChange } = setupEditor("SELECT", 6);
    const event = key("Tab");
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SELECT  ");
    expect(editor.selectionStart).toBe(8);
    expect(editor.inputEvents).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("outdents the current line on Shift+Tab", () => {
    const { editor, onChange } = setupEditor("  SELECT 1", 5);
    const event = key("Tab", { shiftKey: true });
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SELECT 1");
    expect(editor.selectionStart).toBe(3);
    expect(editor.inputEvents).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("indents every selected line on Tab and keeps the selection covering them", () => {
    const { editor, onChange } = setupEditor("SELECT\nFROM", 0, 11);
    const event = key("Tab");
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.ownerDocument.execCommand).toHaveBeenCalledWith(
      "insertText",
      false,
      expect.any(String),
    );
    expect(editor.value).toBe("  SELECT\n  FROM");
    expect(editor.selectionStart).toBe(2);
    expect(editor.selectionEnd).toBe(15);
    expect(editor.inputEvents).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("outdents every selected line on Shift+Tab and keeps the text selected", () => {
    const { editor, onChange } = setupEditor("  a\n    b", 2, 9);
    const event = key("Tab", { shiftKey: true });
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.ownerDocument.execCommand).toHaveBeenCalledWith(
      "insertText",
      false,
      expect.any(String),
    );
    expect(editor.value).toBe("a\n  b");
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe(5);
    expect(editor.inputEvents).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("keeps selected text when Tab is pressed on a within-line selection", () => {
    const { editor } = setupEditor("SELECT", 2, 4);
    editor.dispatch("keydown", key("Tab"));

    expect(editor.value).toBe("SE  LECT");
    expect(editor.selectionStart).toBe(4);
    expect(editor.selectionEnd).toBe(6);
  });

  it("falls back to setRangeText and fires input when execCommand returns false", () => {
    const { editor, onChange } = setupEditor("SELECT", 6);
    editor.ownerDocument.execCommand.mockReturnValue(false);
    const event = key("Tab");
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SELECT  ");
    expect(editor.selectionStart).toBe(8);
    expect(editor.inputEvents).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("uses the setRangeText fallback to delete an outdent when execCommand returns false", () => {
    const { editor, onChange } = setupEditor("  SELECT", 2);
    editor.ownerDocument.execCommand.mockReturnValue(false);
    editor.dispatch("keydown", key("Tab", { shiftKey: true }));

    expect(editor.value).toBe("SELECT");
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe(0);
    expect(editor.inputEvents).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("leaves the editor on Escape then Tab and re-arms on the next Tab", () => {
    const { editor, onChange } = setupEditor("SELECT", 3);

    editor.dispatch("keydown", key("Escape"));
    const exit = key("Tab");
    editor.dispatch("keydown", exit);
    expect(exit.preventDefault).not.toHaveBeenCalled();
    expect(editor.value).toBe("SELECT");
    expect(editor.inputEvents).toBe(0);
    expect(onChange).not.toHaveBeenCalled();

    const indent = key("Tab");
    editor.dispatch("keydown", indent);
    expect(indent.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SEL  ECT");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("disarms Escape-then-Tab when another key or blur happens first", () => {
    const { editor } = setupEditor("SELECT", 3);

    editor.dispatch("keydown", key("Escape"));
    editor.dispatch("keydown", key("ArrowRight"));
    const tab = key("Tab");
    editor.dispatch("keydown", tab);
    expect(tab.preventDefault).toHaveBeenCalledOnce();

    editor.dispatch("keydown", key("Escape"));
    editor.dispatch("blur", {});
    const afterBlur = key("Tab");
    editor.dispatch("keydown", afterBlur);
    expect(afterBlur.preventDefault).toHaveBeenCalledOnce();
  });

  it("does not intercept modified Tab shortcuts", () => {
    const { editor, onChange } = setupEditor("SELECT", 3);
    const event = key("Tab", { ctrlKey: true });
    editor.dispatch("keydown", event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(editor.value).toBe("SELECT");
    expect(editor.ownerDocument.execCommand).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
