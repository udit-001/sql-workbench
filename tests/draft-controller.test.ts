import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDraftController } from "../src/app/draft-controller";
import { draftFromKv } from "../src/bench-kit/draft";
import type { KvBackend } from "../src/bench-kit/idb-kv";
import { createSqlEditor } from "../src/ui/sql-editor";

type Listener = (event: unknown) => void;

class FakeTextarea {
  value = "";
  selectionStart = 0;
  selectionEnd = 0;
  scrollTop = 0;
  scrollLeft = 0;
  focused = false;
  readonly ownerDocument = { execCommand: vi.fn(() => false) };
  readonly listeners = new Map<string, Listener[]>();
  readonly root = { activeElement: null as FakeTextarea | null };

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  dispatch(type: string, event: unknown = { type }): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  getRootNode(): { activeElement: FakeTextarea | null } {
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

function memoryKv(): KvBackend {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async put(key, value) {
      map.set(key, value);
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function openSession(kv: KvBackend) {
  const textarea = new FakeTextarea();
  const highlightLayer = { scrollTop: 0, scrollLeft: 0 };
  const highlightCode = {
    children: [] as unknown[],
    replaceChildren: vi.fn((...nodes: unknown[]) => {
      highlightCode.children = nodes;
    }),
  };
  const editor = createSqlEditor(
    textarea as unknown as HTMLTextAreaElement,
    highlightLayer as unknown as HTMLElement,
    highlightCode as unknown as HTMLElement,
  );
  const controller = createDraftController({ editor, store: draftFromKv(kv) });
  return { textarea, editor, controller };
}

function type(session: ReturnType<typeof openSession>, text: string): void {
  session.textarea.value = text;
  session.textarea.dispatch("input");
}

beforeEach(() => {
  vi.stubGlobal("document", fakeDocument());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("draft controller", () => {
  it("restores the unfinished query on the next visit as a modified draft", async () => {
    const kv = memoryKv();
    const first = openSession(kv);
    await first.controller.present("SELECT *\nFROM t;");
    type(first, "SELECT name\nFROM t");
    await settle();

    const reloaded = openSession(kv);
    const restored = await reloaded.controller.present("SELECT *\nFROM t;");

    expect(restored).toBe(true);
    expect(reloaded.editor.value).toBe("SELECT name\nFROM t");
    expect(reloaded.editor.baseline).toBe("SELECT *\nFROM t;");
    expect(reloaded.editor.modified).toBe(true);
  });

  it("shows the starter text when nothing was saved", async () => {
    const session = openSession(memoryKv());
    const restored = await session.controller.present("SELECT 1");

    expect(restored).toBe(false);
    expect(session.editor.value).toBe("SELECT 1");
    expect(session.editor.modified).toBe(false);
  });

  it("drops a draft saved against a different starter text", async () => {
    const kv = memoryKv();
    const first = openSession(kv);
    await first.controller.present("SELECT 1");
    type(first, "SELECT 2");
    await settle();

    const reloaded = openSession(kv);
    const restored = await reloaded.controller.present("SELECT 9");

    expect(restored).toBe(false);
    expect(reloaded.editor.value).toBe("SELECT 9");
    expect(reloaded.editor.modified).toBe(false);
  });

  it("keeps the restored draft on reload when the learner makes no further edits", async () => {
    const kv = memoryKv();
    const first = openSession(kv);
    await first.controller.present("SELECT 1");
    type(first, "SELECT 2");
    await settle();

    const second = openSession(kv);
    expect(await second.controller.present("SELECT 1")).toBe(true);
    await settle();

    const third = openSession(kv);
    expect(await third.controller.present("SELECT 1")).toBe(true);
    expect(third.editor.value).toBe("SELECT 2");
  });

  it("clears the saved draft when the learner edits back to the starter text", async () => {
    const kv = memoryKv();
    const session = openSession(kv);
    await session.controller.present("SELECT 1");
    type(session, "SELECT 2");
    await settle();
    type(session, "SELECT 1");
    await settle();

    const reloaded = openSession(kv);
    expect(await reloaded.controller.present("SELECT 1")).toBe(false);
  });

  it("clears the saved draft when the starter text is replaced programmatically", async () => {
    const kv = memoryKv();
    const session = openSession(kv);
    await session.controller.present("SELECT 1");
    type(session, "SELECT 2");
    await settle();

    session.editor.setValue("SELECT * FROM other;");
    await settle();

    const reloaded = openSession(kv);
    expect(await reloaded.controller.present("SELECT 1")).toBe(false);
    expect(await reloaded.controller.present("SELECT * FROM other;")).toBe(false);
  });

  it("clears the saved draft when the editor starts a new query, then keeps the starter baseline", async () => {
    const kv = memoryKv();
    const session = openSession(kv);
    await session.controller.present("SELECT 1");
    type(session, "SELECT 2");
    await settle();

    session.editor.clear();
    await settle();
    const reloaded = openSession(kv);
    expect(await reloaded.controller.present("SELECT 1")).toBe(false);

    type(session, "SELECT 3");
    await settle();
    const third = openSession(kv);
    expect(await third.controller.present("SELECT 1")).toBe(true);
    expect(third.editor.value).toBe("SELECT 3");
  });

  it("saves edits made on top of a restored draft", async () => {
    const kv = memoryKv();
    const first = openSession(kv);
    await first.controller.present("SELECT 1");
    type(first, "SELECT 2");
    await settle();

    const second = openSession(kv);
    await second.controller.present("SELECT 1");
    type(second, "SELECT 2, 3");
    await settle();

    const third = openSession(kv);
    expect(await third.controller.present("SELECT 1")).toBe(true);
    expect(third.editor.value).toBe("SELECT 2, 3");
  });

  it("stops saving edits after dispose", async () => {
    const kv = memoryKv();
    const session = openSession(kv);
    await session.controller.present("SELECT 1");
    session.controller.dispose();
    type(session, "SELECT 2");
    await settle();

    const reloaded = openSession(kv);
    expect(await reloaded.controller.present("SELECT 1")).toBe(false);
  });
});
