import { describe, expect, it } from "vitest";
import { createTidyControl } from "../src/ui/tidy-control";
import type { EditorChangeOrigin, SqlEditor } from "../src/ui/sql-editor";
import { FakeDocument } from "./import-dom";

function setup(initial: string) {
  const doc = new FakeDocument();
  const button = doc.createElement();
  const label = doc.createElement();
  const note = doc.createElement();
  const listeners = new Set<(origin: EditorChangeOrigin) => void>();
  const state = { value: initial };
  const editor = {
    get value() {
      return state.value;
    },
    onChange(listener: (origin: EditorChangeOrigin) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    replaceText(next: string) {
      state.value = next;
      for (const listener of listeners) listener("edit");
    },
  } as unknown as SqlEditor;
  const control = createTidyControl({
    button: button as unknown as HTMLButtonElement,
    label: label as unknown as HTMLElement,
    note: note as unknown as HTMLElement,
    editor,
  });
  return {
    button,
    label,
    note,
    editor,
    setValue(next: string) {
      state.value = next;
    },
    edit(next: string) {
      state.value = next;
      for (const listener of listeners) listener("edit");
    },
    control,
  };
}

describe("tidy control", () => {
  it("formats the editor text and offers an undo path until the next edit", () => {
    const ctx = setup("select * from customers where a = 1");

    ctx.button.click();

    expect(ctx.editor.value).toBe("SELECT\n  *\nFROM\n  customers\nWHERE\n  a = 1");
    expect(ctx.label.textContent).toBe("Undo tidy");
    expect(ctx.button.title).toBe("Restore the query text from before you tidied it.");
    expect(ctx.note.textContent).toBe("Tidied SQL");

    ctx.button.click();

    expect(ctx.editor.value).toBe("select * from customers where a = 1");
    expect(ctx.label.textContent).toBe("Tidy SQL");
    expect(ctx.note.textContent).toBe("Restored your query");
  });

  it("drops the undo option once the learner edits the text", () => {
    const ctx = setup("select * from customers");
    ctx.button.click();
    expect(ctx.label.textContent).toBe("Undo tidy");

    ctx.edit("select * from orders");

    expect(ctx.label.textContent).toBe("Tidy SQL");
    expect(ctx.note.textContent).toBe("");
    ctx.button.click();
    expect(ctx.editor.value).toBe("SELECT\n  *\nFROM\n  orders");
    expect(ctx.note.textContent).toBe("Tidied SQL");
  });

  it("reports already tidy input without changing the text", () => {
    const ctx = setup("SELECT\n  1");
    ctx.button.click();

    expect(ctx.editor.value).toBe("SELECT\n  1");
    expect(ctx.label.textContent).toBe("Tidy SQL");
    expect(ctx.note.textContent).toBe("SQL is already tidy");
  });

  it("keeps the text on a parse error and explains where to look", () => {
    const broken = "select * from t where a = 'x";
    const ctx = setup(broken);

    ctx.button.click();

    expect(ctx.editor.value).toBe(broken);
    expect(ctx.label.textContent).toBe("Tidy SQL");
    expect(ctx.note.textContent).toBe(
      "Couldn't tidy SQL — check the SQL near line 1, column 27, then try again.",
    );
  });

  it("disables itself on an empty editor and enables once there is text", () => {
    const ctx = setup("   ");
    expect(ctx.button.disabled).toBe(true);
    ctx.button.click();
    expect(ctx.note.textContent).toBe("");

    ctx.edit("select 1");
    expect(ctx.button.disabled).toBe(false);

    ctx.edit(" ");
    expect(ctx.button.disabled).toBe(true);
  });

  it("removes its listeners on dispose", () => {
    const ctx = setup("select 1");
    ctx.control.dispose();

    ctx.button.click();
    expect(ctx.editor.value).toBe("select 1");

    ctx.edit("select 2");
    expect(ctx.button.disabled).toBe(false);
  });
});
