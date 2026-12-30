import { describe, expect, it, vi } from "vitest";
import { attachEditorKeys, insertIndent, outdentLine } from "../src/ui/editor-keys";

class FakeEditor {
  value = "";
  selectionStart = 0;
  selectionEnd = 0;
  private readonly listeners = new Map<string, ((event: KeyboardEvent) => void)[]>();

  addEventListener(type: string, listener: (event: KeyboardEvent) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  setSelectionRange(start: number, end: number): void {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  dispatch(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event as KeyboardEvent);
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

  it("replaces a selection with two spaces", () => {
    expect(insertIndent("abcdef", 2, 4)).toEqual({ value: "ab  ef", start: 4, end: 4 });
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
});

describe("attachEditorKeys", () => {
  it("inserts two spaces on Tab instead of moving focus", () => {
    const { editor, onChange } = setupEditor("SELECT", 6);
    const event = key("Tab");
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SELECT  ");
    expect(editor.selectionStart).toBe(8);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("outdents the current line on Shift+Tab", () => {
    const { editor, onChange } = setupEditor("  SELECT 1", 5);
    const event = key("Tab", { shiftKey: true });
    editor.dispatch("keydown", event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SELECT 1");
    expect(editor.selectionStart).toBe(3);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("leaves the editor on Escape then Tab and re-arms on the next Tab", () => {
    const { editor, onChange } = setupEditor("SELECT", 3);

    editor.dispatch("keydown", key("Escape"));
    const exit = key("Tab");
    editor.dispatch("keydown", exit);
    expect(exit.preventDefault).not.toHaveBeenCalled();
    expect(editor.value).toBe("SELECT");
    expect(onChange).not.toHaveBeenCalled();

    const indent = key("Tab");
    editor.dispatch("keydown", indent);
    expect(indent.preventDefault).toHaveBeenCalledOnce();
    expect(editor.value).toBe("SEL  ECT");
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
    expect(onChange).not.toHaveBeenCalled();
  });
});
