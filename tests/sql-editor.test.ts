import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqlEditor } from "../src/ui/sql-editor";

type Listener = (event: unknown) => void;

class FakeEditor {
  value = "";
  selectionStart = 0;
  selectionEnd = 0;
  scrollTop = 0;
  scrollLeft = 0;
  focused = false;
  readonly ownerDocument = { execCommand: vi.fn(() => false) };
  readonly listeners = new Map<string, Listener[]>();
  readonly root = { activeElement: null as FakeEditor | null };

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  dispatch(type: string, event: unknown = { type }): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  getRootNode(): { activeElement: FakeEditor | null } {
    return this.root;
  }

  setRangeText(text: string, start: number, end: number): void {
    this.value = this.value.slice(0, start) + text + this.value.slice(end);
  }

  setSelectionRange(start: number, end: number): void {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  focus(): void {
    this.focused = true;
    this.root.activeElement = this;
  }
}

function fakeDocument() {
  return {
    createElement: () => ({ className: "", textContent: "" }),
    createTextNode: (text: string) => ({ textContent: text }),
  };
}

function setup(initialValue = "") {
  const editor = new FakeEditor();
  editor.value = initialValue;
  const highlightLayer = { scrollTop: 0, scrollLeft: 0 };
  const highlightCode = {
    children: [] as unknown[],
    replaceChildren: vi.fn((...nodes: unknown[]) => {
      highlightCode.children = nodes;
    }),
  };
  const surface = createSqlEditor(
    editor as unknown as HTMLTextAreaElement,
    highlightLayer as unknown as HTMLElement,
    highlightCode as unknown as HTMLElement,
  );
  return { editor, highlightLayer, highlightCode, surface };
}

describe("SQL editor surface", () => {
  beforeEach(() => {
    vi.stubGlobal("document", fakeDocument());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refreshes the highlight twin on setValue, input, and scroll", () => {
    const { editor, highlightLayer, highlightCode, surface } = setup();
    editor.scrollTop = 42;
    editor.scrollLeft = 7;
    surface.setValue("SELECT 1");
    expect(surface.value).toBe("SELECT 1");
    expect(highlightCode.replaceChildren).toHaveBeenCalledTimes(1);
    expect(highlightCode.children.length).toBeGreaterThan(1);
    const texts = highlightCode.children.map((node) => (node as { textContent: string }).textContent);
    expect(texts.join("")).toBe("SELECT 1\n");
    expect(highlightLayer.scrollTop).toBe(42);

    surface.setValue("SELECT 2");
    expect(highlightCode.replaceChildren).toHaveBeenCalledTimes(2);

    editor.dispatch("input");
    expect(highlightCode.replaceChildren).toHaveBeenCalledTimes(3);

    editor.scrollTop = 90;
    editor.scrollLeft = 12;
    editor.dispatch("scroll");
    expect(highlightLayer.scrollTop).toBe(90);
    expect(highlightLayer.scrollLeft).toBe(12);
  });

  it("inserts an identifier at the remembered caret with token padding", () => {
    const { editor, surface } = setup("SELECTFROM");
    editor.root.activeElement = editor;
    editor.selectionStart = 6;
    editor.selectionEnd = 6;
    editor.dispatch("keyup");

    surface.insertIdentifier("region");
    expect(editor.value).toBe("SELECT region FROM");
    expect(editor.focused).toBe(true);
    expect(editor.selectionStart).toBe(14);
    expect(editor.selectionEnd).toBe(14);
  });

  it("keeps a dot-qualified insertion glued to the preceding dot", () => {
    const { editor, surface } = setup("o.");
    editor.root.activeElement = editor;
    editor.selectionStart = 2;
    editor.selectionEnd = 2;
    editor.dispatch("keyup");
    surface.insertIdentifier("region");
    expect(editor.value).toBe("o.region");
  });

  it("appends at the end when setValue clears a stale caret", () => {
    const { editor, surface } = setup("abc");
    editor.root.activeElement = editor;
    editor.selectionStart = 1;
    editor.selectionEnd = 1;
    editor.dispatch("keyup");

    surface.setValue("xy", { clearCaret: true });
    surface.insertIdentifier("z");
    expect(editor.value).toBe("xy z");
  });

  it("tracks user edits against the programmatic baseline", () => {
    const { editor, surface } = setup("SELECT 1");
    expect(surface.modified).toBe(false);

    editor.value = "SELECT 2";
    editor.dispatch("input");
    expect(surface.modified).toBe(true);

    editor.value = "SELECT 1";
    editor.dispatch("input");
    expect(surface.modified).toBe(false);

    surface.setValue("SELECT 3");
    expect(surface.modified).toBe(false);

    editor.value = "SELECT 3 " + "-- edited";
    editor.dispatch("input");
    expect(surface.modified).toBe(true);

    surface.setValue("SELECT 4");
    expect(surface.modified).toBe(false);
  });

  it("notifies change listeners on input, setValue, and identifier insertion until unsubscribed", () => {
    const { editor, surface } = setup("SELECT 1");
    const changes = vi.fn();
    const unsubscribe = surface.onChange(changes);

    editor.value = "SELECT 2";
    editor.dispatch("input");
    surface.setValue("SELECT 3");
    surface.insertIdentifier("x");
    expect(changes).toHaveBeenCalledTimes(3);

    unsubscribe();
    surface.setValue("SELECT 4");
    expect(changes).toHaveBeenCalledTimes(3);
  });

  it("reports whether a change came from an edit, a programmatic set, or a draft restore", () => {
    const { editor, surface } = setup("SELECT 1");
    const origins: string[] = [];
    surface.onChange((origin) => origins.push(origin));

    editor.value = "SELECT 2";
    editor.dispatch("input");
    surface.setValue("SELECT 3");
    surface.restoreDraft("SELECT 4");

    expect(origins).toEqual(["edit", "programmatic", "restore"]);
    expect(surface.baseline).toBe("SELECT 3");
  });

  it("restores a draft against the current baseline without replacing it", () => {
    const { surface } = setup();
    surface.setValue("SELECT 1");

    surface.restoreDraft("SELECT 2");
    expect(surface.value).toBe("SELECT 2");
    expect(surface.baseline).toBe("SELECT 1");
    expect(surface.modified).toBe(true);

    surface.restoreDraft("SELECT 1");
    expect(surface.modified).toBe(false);
  });

  it("replaces the text as an edit without touching the baseline or scroll", () => {
    const { editor, highlightLayer, surface } = setup("SELECT 1");
    surface.setValue("SELECT 1");
    editor.scrollTop = 30;
    editor.scrollLeft = 5;
    const origins: string[] = [];
    surface.onChange((origin) => origins.push(origin));

    surface.replaceText("SELECT\n  1");

    expect(surface.value).toBe("SELECT\n  1");
    expect(surface.baseline).toBe("SELECT 1");
    expect(surface.modified).toBe(true);
    expect(origins).toEqual(["edit"]);
    expect(editor.scrollTop).toBe(30);
    expect(editor.scrollLeft).toBe(5);
    expect(highlightLayer.scrollTop).toBe(30);
  });

  it("clears the text for a new query without replacing the baseline", () => {
    const { surface } = setup();
    surface.setValue("SELECT 1");
    const origins: string[] = [];
    surface.onChange((origin) => origins.push(origin));

    surface.clear();

    expect(surface.value).toBe("");
    expect(surface.baseline).toBe("SELECT 1");
    expect(surface.modified).toBe(false);
    expect(origins).toEqual(["programmatic"]);
  });

  it("marks the editor modified after inserting an identifier", () => {
    const { editor, surface } = setup("SELECTFROM");
    editor.root.activeElement = editor;
    editor.selectionStart = 6;
    editor.selectionEnd = 6;
    editor.dispatch("keyup");

    expect(surface.modified).toBe(false);
    surface.insertIdentifier("region");
    expect(surface.modified).toBe(true);

    surface.setValue("SELECT region FROM");
    expect(surface.modified).toBe(false);
  });
});
