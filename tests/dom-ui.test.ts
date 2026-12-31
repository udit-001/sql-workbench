import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DomUi } from "../src/ui/dom-ui";
import type { Outcome } from "../src/bench-kit/engine";
import { DIRTY_CHECK_NOTE } from "../src/bench-kit/bench";

class FakeElement {
  className = "";
  hidden = false;
  disabled = false;
  textContent = "";
  title = "";
  readonly style: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  readonly attrs = new Map<string, string>();
  private readonly listeners = new Map<string, Array<(event: unknown) => void>>();

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  click(): void {
    this.dispatch("click");
  }

  append(...children: FakeElement[]): void {
    this.children.push(...children);
  }

  replaceChildren(...children: FakeElement[]): void {
    this.children.length = 0;
    this.append(...children);
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  querySelector(selector: string): FakeElement | null {
    if (selector === "table" && this.className.split(/\s+/).includes("grid")) return this;
    for (const child of this.children) {
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
}

const previousDocument = (globalThis as { document?: unknown }).document;

beforeEach(() => {
  (globalThis as { document: unknown }).document = {
    createElement: () => new FakeElement(),
    createDocumentFragment: () => new FakeElement(),
  };
});

afterEach(() => {
  if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = previousDocument;
});

function setupUi(onResultsChange?: (present: boolean) => void, canRun: () => boolean = () => true) {
  const runButton = new FakeElement() as unknown as HTMLButtonElement;
  const checkButton = new FakeElement() as unknown as HTMLButtonElement;
  const results = new FakeElement() as unknown as HTMLElement;
  const statusbar = new FakeElement() as unknown as HTMLElement;
  const verdict = new FakeElement() as unknown as HTMLElement;
  const stopButton = new FakeElement() as unknown as HTMLButtonElement;
  const exportSlot = new FakeElement() as unknown as HTMLElement;
  const ui = new DomUi(
    runButton,
    results,
    statusbar,
    verdict,
    () => ({ tables: [], columns: [] }),
    checkButton,
    stopButton,
    onResultsChange,
    exportSlot,
    canRun,
  );
  return { ui, runButton, checkButton, stopButton, results, statusbar, verdict, exportSlot };
}

function findByClass(root: FakeElement, className: string): FakeElement | null {
  for (const child of root.children) {
    if (child.className.split(/\s+/).includes(className)) return child;
    const nested = findByClass(child, className);
    if (nested) return nested;
  }
  return null;
}

describe("DomUi Check answer", () => {
  it("renders the dirty-copy note as a second line in the verdict box", () => {
    const { ui, verdict } = setupUi();
    ui.showVerdict({ outcome: "pass", note: DIRTY_CHECK_NOTE });

    const box = (verdict as unknown as FakeElement).children[0]!;
    const note = box.children.find((child) => child.className === "verdict-note");
    expect(note?.textContent).toBe(DIRTY_CHECK_NOTE);
    expect((verdict as unknown as FakeElement).hidden).toBe(false);
  });

  it("clears the verdict box when showVerdict(undefined) is called", () => {
    const { ui, verdict } = setupUi();
    ui.showVerdict({ outcome: "miss", detail: "row 1 differs" });
    ui.showVerdict(undefined);

    expect((verdict as unknown as FakeElement).hidden).toBe(true);
    expect((verdict as unknown as FakeElement).children).toEqual([]);
  });

  it("disables both Run and Check while a Check is in flight", () => {
    const { ui, runButton, checkButton, statusbar } = setupUi();
    ui.setRunning(true, "check");

    expect((runButton as unknown as FakeElement).disabled).toBe(true);
    expect((checkButton as unknown as FakeElement).disabled).toBe(true);
    expect((checkButton as unknown as FakeElement).textContent).toBe("Checking…");
    expect((statusbar as unknown as FakeElement).textContent).toBe("Checking…");

    ui.setRunning(false);
    expect((checkButton as unknown as FakeElement).textContent).toBe("Check answer");
    expect((checkButton as unknown as FakeElement).disabled).toBe(false);
  });

  it("blocks both buttons when the boot or recovery state blocks the bench", () => {
    const { ui, runButton, checkButton } = setupUi();
    ui.setBlocked(true);
    expect((runButton as unknown as FakeElement).disabled).toBe(true);
    expect((checkButton as unknown as FakeElement).disabled).toBe(true);
  });

  it("keeps Run and Check disabled while the editor has no runnable SQL", () => {
    let hasSql = false;
    const { ui, runButton, checkButton } = setupUi(undefined, () => hasSql);
    ui.setBlocked(true);
    ui.setBlocked(false);
    expect((runButton as unknown as FakeElement).disabled).toBe(true);
    expect((checkButton as unknown as FakeElement).disabled).toBe(true);

    hasSql = true;
    ui.syncAvailability();
    expect((runButton as unknown as FakeElement).disabled).toBe(false);
    expect((checkButton as unknown as FakeElement).disabled).toBe(false);

    ui.setRunning(true, "run");
    hasSql = false;
    ui.syncAvailability();
    expect((runButton as unknown as FakeElement).disabled).toBe(true);
  });

  it("shows Stop only while a query is running", () => {
    const { ui, stopButton } = setupUi();
    ui.setRunning(true, "run");
    expect((stopButton as unknown as FakeElement).hidden).toBe(false);

    ui.setRunning(false);
    expect((stopButton as unknown as FakeElement).hidden).toBe(true);
  });

  it("labels and fades a stale verdict left over from the last Check", () => {
    const { ui, verdict } = setupUi();
    ui.showVerdict({ outcome: "pass", stale: true });

    const box = (verdict as unknown as FakeElement).children[0]!;
    expect(box.className).toContain("stale");
    const label = box.children.find((child) => child.className === "verdict-stale");
    expect(label?.textContent).toBe("From your last check");
  });

  it("replaces the previous query table with the stop message", () => {
    const { ui, results } = setupUi();
    ui.showOutcome({
      kind: "ok",
      columns: ["id"],
      rows: [[1]],
      rowCount: 1,
      truncated: false,
      ms: 1,
    });
    const pane = results as unknown as FakeElement;
    expect(pane.querySelector("table")).not.toBeNull();

    ui.showStopped();

    expect(pane.querySelector("table")).toBeNull();
    expect(pane.children[0]?.textContent).toBe("Query stopped - data reset to the original");
  });

  it("leaves a non-table results pane untouched on stop", () => {
    const { ui, results } = setupUi();
    ui.showBootError("Fixture missing");
    const pane = results as unknown as FakeElement;
    const before = pane.children[0]!;

    ui.showStopped();

    expect(pane.children[0]).toBe(before);
  });

  it("shows a check outcome in the results pane", () => {
    const { ui, results, statusbar } = setupUi();
    const outcome: Outcome = {
      kind: "ok",
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      ms: 1,
    };
    ui.showOutcome(outcome);
    expect((results as unknown as FakeElement).children).toHaveLength(1);
    expect((statusbar as unknown as FakeElement).textContent).toContain("statement executed");
  });
});

describe("DomUi results invalidation", () => {
  it("reports results presence and clears the pane when the database changes", () => {
    const changes: boolean[] = [];
    const { ui, results } = setupUi((present) => changes.push(present));
    const pane = results as unknown as FakeElement;

    ui.showOutcome({
      kind: "ok",
      columns: ["id"],
      rows: [[1]],
      rowCount: 1,
      truncated: false,
      ms: 1,
    });
    expect(changes).toEqual([true]);
    expect(pane.children).not.toEqual([]);

    ui.clearResults();
    expect(pane.children).toEqual([]);
    expect(changes).toEqual([true, false]);

    ui.clearResults();
    expect(changes).toEqual([true, false]);
  });

  it("reports boot errors as results presence", () => {
    const changes: boolean[] = [];
    const { ui } = setupUi((present) => changes.push(present));

    ui.showBootError("Fixture missing");
    expect(changes).toEqual([true]);
  });
});

describe("DomUi results export", () => {
  function tabularOutcome() {
    return {
      kind: "ok" as const,
      columns: ["id"],
      rows: [[1]],
      rowCount: 1,
      truncated: false,
      ms: 1,
    };
  }

  it("mounts the export toolbar in the tab-bar slot, not above the table", () => {
    const { ui, results, exportSlot } = setupUi();
    ui.showOutcome(tabularOutcome());

    const slot = exportSlot as unknown as FakeElement;
    const toolbar = slot.children[0];
    expect(toolbar?.className).toBe("result-export");
    expect(findByClass(results as unknown as FakeElement, "result-export")).toBeNull();
    expect(findByClass(results as unknown as FakeElement, "grid")).not.toBeNull();
  });

  it("clears the export slot when the next outcome is not tabular", () => {
    const { ui, exportSlot } = setupUi();
    const slot = exportSlot as unknown as FakeElement;

    ui.showOutcome(tabularOutcome());
    expect(slot.children).toHaveLength(1);

    ui.showOutcome({
      kind: "ok",
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      ms: 1,
    });
    expect(slot.children).toHaveLength(0);

    ui.showOutcome(tabularOutcome());
    ui.showOutcome({ kind: "error", message: "no such table: missing" });
    expect(slot.children).toHaveLength(0);
  });

  it("clears the export slot on clearResults and stopped runs", () => {
    const { ui, results, exportSlot } = setupUi();
    const slot = exportSlot as unknown as FakeElement;

    ui.showOutcome(tabularOutcome());
    ui.clearResults();
    expect(slot.children).toHaveLength(0);

    ui.showOutcome(tabularOutcome());
    (results as unknown as FakeElement).querySelector = (selector: string) =>
      selector === "table" ? new FakeElement() : null;
    ui.showStopped();
    expect(slot.children).toHaveLength(0);
  });
});
