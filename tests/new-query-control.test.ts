import { describe, expect, it } from "vitest";
import { createNewQueryControl } from "../src/ui/new-query-control";
import type { EditorChangeOrigin, SqlEditor } from "../src/ui/sql-editor";
import { FakeDocument, type FakeElement } from "./import-dom";

function setup(initial: string, results: boolean) {
  const doc = new FakeDocument();
  const button = doc.createElement();
  const listeners = new Set<(origin: EditorChangeOrigin) => void>();
  const state = { value: initial, results };
  const calls = { clearedResults: 0, clearedVerdict: 0, focused: 0 };
  const statuses: string[] = [];
  const editor = {
    get value() {
      return state.value;
    },
    clear() {
      state.value = "";
      for (const listener of listeners) listener("programmatic");
    },
    onChange(listener: (origin: EditorChangeOrigin) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as SqlEditor;
  const control = createNewQueryControl({
    button: button as unknown as HTMLButtonElement,
    editor,
    hasResults: () => state.results,
    clearResults: () => {
      calls.clearedResults++;
      state.results = false;
    },
    clearVerdict: () => {
      calls.clearedVerdict++;
    },
    setStatus: (text) => statuses.push(text),
    focusEditor: () => {
      calls.focused++;
    },
  });
  return {
    button: button as FakeElement,
    statuses,
    calls,
    control,
    state,
    edit(next: string) {
      state.value = next;
      for (const listener of listeners) listener("edit");
    },
  };
}

describe("new query control", () => {
  it("stays disabled while there is no query and no results", () => {
    const ctx = setup("", false);
    expect(ctx.button.disabled).toBe(true);

    ctx.edit("SELECT 1");
    expect(ctx.button.disabled).toBe(false);

    ctx.edit("   ");
    expect(ctx.button.disabled).toBe(true);

    ctx.state.results = true;
    ctx.control.sync();
    expect(ctx.button.disabled).toBe(false);
  });

  it("clears the query and results, drops the verdict, and returns focus to the editor", () => {
    const ctx = setup("SELECT 1", true);

    ctx.button.click();

    expect(ctx.state.value).toBe("");
    expect(ctx.state.results).toBe(false);
    expect(ctx.calls).toEqual({ clearedResults: 1, clearedVerdict: 1, focused: 1 });
    expect(ctx.statuses).toEqual(["Ready for a new query"]);
    expect(ctx.button.disabled).toBe(true);
  });

  it("does nothing while disabled", () => {
    const ctx = setup("", false);

    ctx.button.click();

    expect(ctx.state.value).toBe("");
    expect(ctx.calls).toEqual({ clearedResults: 0, clearedVerdict: 0, focused: 0 });
    expect(ctx.statuses).toEqual([]);
  });
});
