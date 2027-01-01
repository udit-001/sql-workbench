import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeElement, deferred } from "./import-dom";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import type { Outcome } from "../src/bench-kit/engine";
import type { SchemaTable } from "../src/bench-kit/schema";
import { createTablePreviewModal, type TablePreviewElements } from "../src/ui/table-preview-modal";

afterEach(() => {
  vi.unstubAllGlobals();
});

function table(partial: Partial<SchemaTable> = {}): SchemaTable {
  return {
    name: "orders",
    rowCount: 2,
    columns: [{ name: "id", type: "INTEGER" }],
    ...partial,
  };
}

function setup(handler: (sql: string) => Outcome | Promise<Outcome>) {
  const document = new FakeDocument();
  vi.stubGlobal("document", document);
  const elements = {
    overlay: document.createElement(),
    title: document.createElement(),
    meta: document.createElement(),
    body: document.createElement(),
    closeButton: document.createElement(),
  };
  const engine = new FakeEngine(handler);
  const modal = createTablePreviewModal(
    elements as unknown as TablePreviewElements,
    engine,
  );
  return { document, elements, engine, modal };
}

function containsText(element: FakeElement, text: string): boolean {
  if (element.textContent === text) return true;
  return element.children.some(
    (child) => child instanceof FakeElement && containsText(child, text),
  );
}

function rowsOf(body: FakeElement): FakeElement[] {
  const findTable = (element: FakeElement): FakeElement | null => {
    if (element.className.split(/\s+/).includes("grid")) return element;
    for (const child of element.children) {
      if (child instanceof FakeElement) {
        const found = findTable(child);
        if (found) return found;
      }
    }
    return null;
  };
  const grid = findTable(body);
  if (!grid) return [];
  const bodyEl = grid.children[1];
  return bodyEl instanceof FakeElement ? (bodyEl.children as FakeElement[]) : [];
}

describe("table preview modal", () => {
  it("opens with loading feedback then renders the first rows and the total", async () => {
    const pending = deferred<Outcome>();
    const { elements, engine, modal, document } = setup(() => pending.promise);

    const opening = modal.open(table({ rowCount: 250 }));

    expect(elements.overlay.classList.contains("on")).toBe(true);
    expect(elements.title.textContent).toBe("orders");
    expect(elements.meta.textContent).toBe("Loading rows…");
    expect(document.activeElement).toBe(elements.closeButton);
    expect(engine.runCalls).toEqual(['SELECT * FROM "orders" LIMIT 100']);

    pending.resolve(
      okOutcome({
        columns: ["id", "name"],
        rows: [
          [1, "Ada"],
          [2, null],
        ],
      }),
    );
    await opening;

    expect(elements.meta.textContent).toBe("First 2 of 250 rows");
    expect(containsText(elements.body, "Ada")).toBe(true);
    expect(containsText(elements.body, "NULL")).toBe(true);
    expect(rowsOf(elements.body)).toHaveLength(2);
  });

  it("uses row wording when the table fits inside the limit", async () => {
    const { elements, modal } = setup(() =>
      okOutcome({ columns: ["id"], rows: [[1], [2]] }),
    );

    await modal.open(table({ rowCount: 2 }));

    expect(elements.meta.textContent).toBe("2 rows");
  });

  it("shows an empty message and zero-row summary for an empty table", async () => {
    const { elements, modal } = setup(() => okOutcome({ columns: ["id"], rows: [] }));

    await modal.open(table({ rowCount: 0 }));

    expect(elements.meta.textContent).toBe("No rows");
    expect(containsText(elements.body, "This table has no rows.")).toBe(true);
    expect(rowsOf(elements.body)).toEqual([]);
  });

  it("shows the engine error verbatim when the table cannot be read", async () => {
    const { elements, modal } = setup(() => errorOutcome("no such table: orders"));

    await modal.open(table());

    expect(elements.meta.textContent).toBe("Could not load rows");
    expect(containsText(elements.body, "no such table: orders")).toBe(true);
  });

  it("closes on Escape and on the Close button, returning focus to the opener", async () => {
    const { document, elements, modal } = setup(() =>
      okOutcome({ columns: ["id"], rows: [[1]] }),
    );
    const opener = document.createElement();
    document.activeElement = opener;

    await modal.open(table());
    document.dispatchKey("Escape");

    expect(modal.isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener);

    await modal.open(table());
    elements.closeButton.click();

    expect(modal.isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it("marks the overlay closing before hiding it, and cancels the hide when reopened", async () => {
    vi.useFakeTimers();
    try {
      const { elements, modal } = setup(() => okOutcome({ columns: ["id"], rows: [[1]] }));
      await modal.open(table());

      elements.closeButton.click();
      expect(modal.isOpen()).toBe(false);
      expect(elements.overlay.classList.contains("closing")).toBe(true);
      vi.advanceTimersByTime(199);
      expect(elements.overlay.classList.contains("closing")).toBe(true);
      vi.advanceTimersByTime(1);
      expect(elements.overlay.classList.contains("closing")).toBe(false);

      await modal.open(table());
      elements.closeButton.click();
      void modal.open(table());
      expect(modal.isOpen()).toBe(true);
      expect(elements.overlay.classList.contains("closing")).toBe(false);
      vi.advanceTimersByTime(200);
      expect(elements.overlay.classList.contains("closing")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes when the backdrop is clicked", async () => {
    const { elements, modal } = setup(() => okOutcome({ columns: ["id"], rows: [[1]] }));
    await modal.open(table());

    elements.overlay.dispatch("click", { target: elements.overlay });

    expect(modal.isOpen()).toBe(false);
  });

  it("ignores a slow load after the modal closed or another table was opened", async () => {
    const first = deferred<Outcome>();
    const second = deferred<Outcome>();
    const { elements, modal } = setup((sql) =>
      sql.includes('"orders"') ? first.promise : second.promise,
    );

    void modal.open(table({ name: "orders", rowCount: 1 }));
    void modal.open(table({ name: "users", rowCount: 1 }));
    second.resolve(okOutcome({ columns: ["id"], rows: [[9]] }));
    await Promise.resolve();
    await Promise.resolve();
    first.resolve(okOutcome({ columns: ["id"], rows: [[1]] }));
    await Promise.resolve();
    await Promise.resolve();

    expect(elements.title.textContent).toBe("users");
    expect(containsText(elements.body, "9")).toBe(true);
    expect(containsText(elements.body, "1")).toBe(false);
  });
});
