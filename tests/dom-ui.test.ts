import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DomUi } from "../src/ui/dom-ui";
import type {
  Outcome,
  SqlValue,
  StatementFailure,
  StatementSuccess,
} from "../src/bench-kit/engine";
import { DIRTY_CHECK_NOTE } from "../src/bench-kit/bench";

class FakeElement {
  className = "";
  hidden = false;
  disabled = false;
  textContent = "";
  title = "";
  tabIndex = -1;
  focused = false;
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

  focus(): void {
    this.focused = true;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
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
  const exportSlot = new FakeElement() as unknown as HTMLElement;
  const ui = new DomUi(
    runButton,
    results,
    statusbar,
    verdict,
    () => ({ tables: [], columns: [] }),
    checkButton,
    onResultsChange,
    exportSlot,
    canRun,
  );
  return { ui, runButton, checkButton, results, statusbar, verdict, exportSlot };
}

function findByClass(root: FakeElement, className: string): FakeElement | null {
  for (const child of root.children) {
    if (child.className.split(/\s+/).includes(className)) return child;
    const nested = findByClass(child, className);
    if (nested) return nested;
  }
  return null;
}

function findAllByClass(root: FakeElement, className: string): FakeElement[] {
  const found: FakeElement[] = [];
  for (const child of root.children) {
    if (child.className.split(/\s+/).includes(className)) found.push(child);
    found.push(...findAllByClass(child, className));
  }
  return found;
}

function okStatement(overrides: Partial<StatementSuccess> = {}): StatementSuccess {
  const rows = (overrides.rows ?? [[1]]) as SqlValue[][];
  return {
    kind: "ok",
    sql: "SELECT 1",
    columns: ["id"],
    rows,
    rowCount: rows.length,
    truncated: false,
    ms: 1,
    ...overrides,
  };
}

function singleOutcome(
  columns: string[] = ["id"],
  rows: Array<Array<string | number>> = [[1]],
  overrides: Partial<StatementSuccess> = {},
): Outcome {
  const statement = okStatement({ columns, rows: rows as SqlValue[][], ...overrides });
  return { kind: "ok", statements: [statement], ms: statement.ms };
}

function errorOutcome(message: string): Outcome {
  return {
    kind: "error",
    statements: [{ kind: "error", sql: "", message, ms: 1 }],
    ms: 1,
    message,
  };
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

  it("turns the active button into Stop while a Check is in flight", () => {
    const { ui, runButton, checkButton, statusbar } = setupUi();
    ui.setRunning(true, "check");

    expect((runButton as unknown as FakeElement).disabled).toBe(true);
    expect((checkButton as unknown as FakeElement).disabled).toBe(false);
    expect((checkButton as unknown as FakeElement).textContent).toBe("■ Stop");
    expect((checkButton as unknown as FakeElement).getAttribute("data-stopping")).toBe("");
    expect((statusbar as unknown as FakeElement).textContent).toBe("Checking…");

    ui.setRunning(false);
    expect((checkButton as unknown as FakeElement).textContent).toBe("Check answer");
    expect((checkButton as unknown as FakeElement).getAttribute("data-stopping")).toBeNull();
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
    expect((runButton as unknown as FakeElement).disabled).toBe(false);
    expect((runButton as unknown as FakeElement).textContent).toBe("■ Stop");
  });

  it("turns the Run button into Stop while running and restores it after", () => {
    const { ui, runButton, checkButton } = setupUi();
    ui.setRunning(true, "run");

    expect((runButton as unknown as FakeElement).textContent).toBe("■ Stop");
    expect((runButton as unknown as FakeElement).disabled).toBe(false);
    expect((runButton as unknown as FakeElement).getAttribute("data-stopping")).toBe("");
    expect((checkButton as unknown as FakeElement).disabled).toBe(true);

    ui.setRunning(false);
    expect((runButton as unknown as FakeElement).textContent).toBe("▸ Run query");
    expect((runButton as unknown as FakeElement).getAttribute("data-stopping")).toBeNull();
    expect((runButton as unknown as FakeElement).disabled).toBe(false);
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
    ui.showOutcome(singleOutcome(["id"], [[1]]));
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
    ui.showOutcome(singleOutcome([], []));
    expect((results as unknown as FakeElement).children).toHaveLength(1);
    expect((statusbar as unknown as FakeElement).textContent).toContain("statement executed");
  });
});

describe("DomUi results invalidation", () => {
  it("reports results presence and clears the pane when the database changes", () => {
    const changes: boolean[] = [];
    const { ui, results } = setupUi((present) => changes.push(present));
    const pane = results as unknown as FakeElement;

    ui.showOutcome(singleOutcome(["id"], [[1]]));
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
    return singleOutcome(["id"], [[1]]);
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

    ui.showOutcome(singleOutcome([], []));
    expect(slot.children).toHaveLength(0);

    ui.showOutcome(tabularOutcome());
    ui.showOutcome(errorOutcome("no such table: missing"));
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

describe("DomUi statement tabs", () => {
  function statement(overrides: Partial<StatementSuccess> = {}): StatementSuccess {
    return okStatement(overrides);
  }

  function threeStatements(): Outcome {
    return {
      kind: "ok",
      statements: [
        statement({ sql: "CREATE TEMP TABLE t(x)", columns: [], rows: [], rowCount: 0 }),
        statement({ sql: "SELECT x FROM t", columns: ["x"], rows: [[7]], rowCount: 1 }),
        statement({
          sql: "SELECT id, status FROM orders LIMIT 10",
          columns: ["id", "status"],
          rows: [[1, "paid"], [2, "pending"]],
          rowCount: 2,
          ms: 2,
        }),
      ],
      ms: 4,
    };
  }

  it("renders one tab per executed statement and selects the first result-bearing statement", () => {
    const { ui, results, statusbar, exportSlot } = setupUi();
    ui.showOutcome(threeStatements());

    const pane = results as unknown as FakeElement;
    const tabs = findAllByClass(pane, "result-tab");
    expect(tabs.map((tab) => findByClass(tab, "result-tab-label")?.textContent)).toEqual([
      "Query 1",
      "Query 2",
      "Query 3",
    ]);
    expect(tabs.map((tab) => findByClass(tab, "result-tab-meta")?.textContent)).toEqual([
      "No rows",
      "1 row",
      "2 rows",
    ]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    expect(findAllByClass(pane, "grid")).toHaveLength(1);

    const caption = findByClass(pane, "result-caption");
    expect(caption?.children[0]?.textContent).toBe("SELECT x FROM t");
    expect(caption?.children[1]?.textContent).toBe("1 row · 1 ms");
    expect((statusbar as unknown as FakeElement).textContent).toBe(
      "1 row · 1 ms · showing all",
    );
    const slot = exportSlot as unknown as FakeElement;
    expect(slot.children).toHaveLength(1);
    expect(slot.children[0]?.children[0]?.textContent).toBe("Export · Query 2");
  });

  it("switches active statement on click and updates status and export together", () => {
    const { ui, results, statusbar, exportSlot } = setupUi();
    ui.showOutcome(threeStatements());
    const pane = results as unknown as FakeElement;
    const tabs = findAllByClass(pane, "result-tab");

    tabs[2]!.click();

    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "false", "true"]);
    expect(findByClass(pane, "result-sql")?.textContent).toBe(
      "SELECT id, status FROM orders LIMIT 10",
    );
    expect((statusbar as unknown as FakeElement).textContent).toBe(
      "2 rows · 2 ms · showing all",
    );
    const slot = exportSlot as unknown as FakeElement;
    expect(slot.children[0]?.children[0]?.textContent).toBe("Export · Query 3");

    tabs[0]!.click();

    expect(findByClass(pane, "result-sql")?.textContent).toBe(
      "CREATE TEMP TABLE t(x)",
    );
    expect((statusbar as unknown as FakeElement).textContent).toBe(
      "0 rows · 1 ms · showing all · statement executed",
    );
    expect(slot.children).toHaveLength(0);
  });

  it("moves tabs with arrow, Home, and End keys and focuses the selected tab", () => {
    const { ui, results } = setupUi();
    ui.showOutcome({
      kind: "ok",
      statements: [
        statement({ sql: "SELECT 1", columns: ["x"], rows: [[1]], rowCount: 1 }),
        statement({ sql: "SELECT 2", columns: ["x"], rows: [[2]], rowCount: 1 }),
        statement({ sql: "SELECT 3", columns: ["x"], rows: [[3]], rowCount: 1 }),
      ],
      ms: 3,
    });
    const pane = results as unknown as FakeElement;
    const tablist = findByClass(pane, "result-tabs")!;
    const tabs = findAllByClass(pane, "result-tab");
    const event = (key: string) => ({
      key,
      preventDefault() {},
    });

    tablist.dispatch("keydown", event("ArrowRight"));
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabs[1]!.focused).toBe(true);

    tablist.dispatch("keydown", event("End"));
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "false", "true"]);

    tablist.dispatch("keydown", event("ArrowRight"));
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);

    tablist.dispatch("keydown", event("Home"));
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
  });

  it("opens a failed run on the error tab while earlier results stay reachable", () => {
    const { ui, results, statusbar, exportSlot } = setupUi();
    const first = statement({ sql: "SELECT 1 AS x", columns: ["x"], rows: [[1]], rowCount: 1 });
    const failed: StatementFailure = {
      kind: "error",
      sql: "SELECT * FROM missing",
      message: "no such table: missing",
      ms: 1,
    };
    ui.showOutcome({
      kind: "error",
      statements: [first, failed],
      ms: 3,
      message: "no such table: missing",
    });

    const pane = results as unknown as FakeElement;
    const tabs = findAllByClass(pane, "result-tab");
    expect(tabs.map((tab) => findByClass(tab, "result-tab-label")?.textContent)).toEqual([
      "Query 1",
      "Query 2",
    ]);
    expect(tabs.map((tab) => findByClass(tab, "result-tab-meta")?.textContent)).toEqual([
      "1 row",
      "Failed",
    ]);
    expect(tabs.map((tab) => tab.className)).toEqual(["result-tab", "result-tab failed on"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect((statusbar as unknown as FakeElement).textContent).toBe(
      "Query failed — see the message above",
    );
    expect(findByClass(pane, "error-panel")).not.toBeNull();
    expect((exportSlot as unknown as FakeElement).children).toHaveLength(0);

    tabs[0]!.click();

    expect(tabs.map((tab) => tab.className)).toEqual(["result-tab on", "result-tab failed"]);
    expect(findAllByClass(pane, "grid")).toHaveLength(1);
    expect((statusbar as unknown as FakeElement).textContent).toBe(
      "Query failed — see the message above",
    );
    const slot = exportSlot as unknown as FakeElement;
    expect(slot.children[0]?.children[0]?.textContent).toBe("Export · Query 1");
  });

  it("shows a disabled running tab with a spinner while a query executes", () => {
    const { ui, results, exportSlot } = setupUi();
    ui.setRunning(true, "run");

    const pane = results as unknown as FakeElement;
    const tabs = findAllByClass(pane, "result-tab");
    expect(tabs).toHaveLength(1);
    expect(tabs[0]!.className).toBe("result-tab running on");
    expect(tabs[0]!.disabled).toBe(true);
    expect(findByClass(tabs[0]!, "result-tab-label")?.textContent).toBe("Query 1");
    expect(findByClass(tabs[0]!, "result-tab-spinner")).not.toBeNull();
    expect(findByClass(tabs[0]!, "result-tab-meta")?.textContent).toBe("Running");
    expect(pane.getAttribute("aria-busy")).toBe("true");
    expect((exportSlot as unknown as FakeElement).children).toHaveLength(0);

    ui.showOutcome(singleOutcome(["id"], [[1]]));
    ui.setRunning(false);

    expect(findAllByClass(pane, "result-tab")).toHaveLength(0);
    expect(pane.getAttribute("aria-busy")).toBeNull();
    expect(findByClass(pane, "grid")).not.toBeNull();
  });

  it("replaces a running placeholder with the stop message", () => {
    const { ui, results } = setupUi();
    ui.setRunning(true, "run");
    ui.showStopped();

    const pane = results as unknown as FakeElement;
    expect(findAllByClass(pane, "result-tab")).toHaveLength(0);
    expect(pane.children[0]?.textContent).toBe("Query stopped - data reset to the original");
  });

  it("restores the previous outcome if a run ends without a new outcome", () => {
    const { ui, results } = setupUi();
    const pane = results as unknown as FakeElement;
    ui.showOutcome(singleOutcome(["id"], [[1]]));
    ui.setRunning(true, "run");
    expect(findAllByClass(pane, "result-tab")).toHaveLength(1);

    ui.setRunning(false);

    expect(findAllByClass(pane, "result-tab")).toHaveLength(0);
    expect(findByClass(pane, "grid")).not.toBeNull();
  });
});
