import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBenchSession } from "../src/app/bench-session";
import { FixtureError } from "../src/bench-kit/fixture";
import { recoveryDoneMessage, recoveryProgressMessage } from "../src/bench-kit/recovery";
import type { ThemeController } from "../src/bench-kit/theme-controller";
import type { MountOptions } from "../src/app/contracts";

type MockFn = ReturnType<typeof vi.fn>;
interface MockContext {
  engine: {
    dead: boolean;
    isDisposed: boolean;
    respawn: MockFn;
    stop: MockFn;
    load: MockFn;
    run: MockFn;
    check: MockFn;
    dispose: MockFn;
  };
  csv: { dispose: MockFn };
  ui: {
    setBlocked: MockFn;
    setStatus: MockFn;
    showStopped: MockFn;
    showBootError: MockFn;
    clearResults: MockFn;
    setRunning: MockFn;
    showOutcome: MockFn;
    showVerdict: MockFn;
    activeAction: MockFn;
  };
  editor: {
    value: string;
    baseline: string;
    modified: boolean;
    setValue: MockFn;
    clear: MockFn;
    replaceText: MockFn;
    restoreDraft: MockFn;
    refreshHighlight: MockFn;
    insertIdentifier: MockFn;
    onChange: MockFn;
  };
  problem: { current: MockFn; set: MockFn };
  journal: {
    attempts: { run: MockFn; check: MockFn };
    recordEvent: MockFn;
    refresh: MockFn;
    refreshLabels: MockFn;
    exportMarkdown: MockFn;
    events: MockFn;
  };
  views: { select: MockFn; showResultsAfterCompletion: MockFn; dispose: MockFn };
  schema: {
    tableCount: number;
    context: MockFn;
    refresh: MockFn;
    activateDiagram: MockFn;
  };
  imports: {
    find: MockFn;
    notice: MockFn;
    restore: MockFn;
    discard: MockFn;
    names: MockFn;
    remove: MockFn;
    isModalOpen: MockFn;
    dispose: MockFn;
  };
  confirmDialog: {
    ask: MockFn;
    dispose: MockFn;
  };
  tablePreview: {
    open: MockFn;
    close: MockFn;
    isOpen: MockFn;
    dispose: MockFn;
  };
  tables: Array<{ name: string; columns: unknown[] }>;
  fixture?: { id: string; title: string; sql: string };
  fetchError?: unknown;
}

const h = vi.hoisted(() => ({ ctx: {} as MockContext }));

vi.mock("../src/bench-kit/wasm/wasm-engine", () => ({
  WasmEngine: { spawn: () => h.ctx.engine },
}));
vi.mock("../src/bench-kit/csv-worker", () => ({
  CsvWorker: { spawn: () => h.ctx.csv },
}));
vi.mock("../src/ui/dom-ui", () => ({
  DomUi: class {
    constructor() {
      Object.assign(this, h.ctx.ui);
    }
  },
}));
vi.mock("../src/ui/sql-editor", () => ({
  createSqlEditor: () => h.ctx.editor,
}));
vi.mock("../src/ui/problem-slot", () => ({
  createProblemSlot: () => h.ctx.problem,
}));
vi.mock("../src/ui/journal-panel", () => ({
  createJournalPanel: () => h.ctx.journal,
}));
vi.mock("../src/ui/bench-views", () => ({
  createBenchViews: () => h.ctx.views,
}));
vi.mock("../src/ui/schema-view", () => ({
  createSchemaView: () => h.ctx.schema,
}));
vi.mock("../src/ui/csv-imports", () => ({
  createCsvImports: () => h.ctx.imports,
}));
vi.mock("../src/ui/confirm-dialog", () => ({
  createConfirmDialog: () => h.ctx.confirmDialog,
}));
vi.mock("../src/ui/table-preview-modal", () => ({
  createTablePreviewModal: () => h.ctx.tablePreview,
}));
vi.mock("../src/bench-kit/schema", () => ({
  loadSchema: vi.fn(async () => h.ctx.tables),
}));
vi.mock("../src/bench-kit/fixture", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/bench-kit/fixture")>();
  return {
    ...actual,
    fetchDataset: vi.fn(async () => {
      if (h.ctx.fetchError) throw h.ctx.fetchError;
      return h.ctx.fixture;
    }),
  };
});

type Listener = (event: unknown) => void;

function fakeElement() {
  const listeners = new Map<string, Listener[]>();
  return {
    textContent: "",
    title: "",
    hidden: false,
    disabled: false,
    focus: vi.fn(),
    addEventListener(type: string, listener: Listener): void {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener(type: string, listener: Listener): void {
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter((entry) => entry !== listener));
    },
    click(): void {
      for (const listener of listeners.get("click") ?? []) listener({ currentTarget: null });
    },
  };
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function until(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not reached");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function okRunOutcome() {
  return {
    kind: "ok" as const,
    statements: [
      {
        kind: "ok" as const,
        sql: "",
        columns: ["one"],
        rows: [[1]],
        rowCount: 1,
        truncated: false,
        ms: 1,
      },
    ],
    ms: 1,
  };
}

function setup(opts: MountOptions = {}, editorValue = "") {
  const elements = new Map<string, ReturnType<typeof fakeElement>>();
  const element = (id: string) => {
    let el = elements.get(id);
    if (!el) {
      el = fakeElement();
      elements.set(id, el);
    }
    return el;
  };
  const host = {
    classList: { add: vi.fn(), remove: vi.fn() },
    dataset: {} as Record<string, string>,
    innerHTML: "",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const theme = {
    current: "light",
    set: vi.fn(),
    followHost: vi.fn(),
    dispose: vi.fn(),
  };
  const engine: MockContext["engine"] = {
    dead: false,
    isDisposed: false,
    respawn: vi.fn(function (this: { dead: boolean }) {
      this.dead = false;
    }),
    stop: vi.fn(function (this: { dead: boolean }) {
      this.dead = true;
    }),
    load: vi.fn(async () => {}),
    run: vi.fn(async () => okRunOutcome()),
    check: vi.fn(async () => okRunOutcome()),
    dispose: vi.fn(),
  };
  const ctx: MockContext = {
    engine,
    csv: { dispose: vi.fn() },
    ui: {
      setBlocked: vi.fn(),
      setStatus: vi.fn(),
      showStopped: vi.fn(),
      showBootError: vi.fn(),
      clearResults: vi.fn(),
      setRunning: vi.fn(),
      showOutcome: vi.fn(),
      showVerdict: vi.fn(),
      activeAction: vi.fn(() => null),
    },
    editor: {
      value: editorValue,
      baseline: "",
      modified: false,
      setValue: vi.fn(),
      clear: vi.fn(),
      replaceText: vi.fn(),
      restoreDraft: vi.fn(),
      refreshHighlight: vi.fn(),
      insertIdentifier: vi.fn(),
      onChange: vi.fn(() => vi.fn()),
    },
    problem: { current: vi.fn(() => null), set: vi.fn() },
    journal: {
      attempts: { run: vi.fn(), check: vi.fn() },
      recordEvent: vi.fn(async () => {}),
      refresh: vi.fn(async () => {}),
      refreshLabels: vi.fn(),
      exportMarkdown: vi.fn(async () => "# journal"),
      events: vi.fn(async () => []),
    },
    views: { select: vi.fn(), showResultsAfterCompletion: vi.fn(), dispose: vi.fn() },
    schema: {
      tableCount: 3,
      context: vi.fn(() => ({ tables: [], columns: [] })),
      refresh: vi.fn(async () => {}),
      activateDiagram: vi.fn(),
    },
    imports: {
      find: vi.fn(),
      notice: vi.fn(() => ""),
      restore: vi.fn(async () => {}),
      discard: vi.fn(async () => {}),
      names: vi.fn(() => []),
      remove: vi.fn(async () => {}),
      isModalOpen: vi.fn(() => false),
      dispose: vi.fn(),
    },
    confirmDialog: {
      ask: vi.fn(async () => true),
      dispose: vi.fn(),
    },
    tablePreview: {
      open: vi.fn(async () => {}),
      close: vi.fn(),
      isOpen: vi.fn(() => false),
      dispose: vi.fn(),
    },
    tables: [{ name: "Album", columns: [] }],
  };
  h.ctx = ctx;
  const session = createBenchSession({
    host: host as unknown as HTMLElement,
    opts,
    $: ((id: string) => element(id)) as <T extends HTMLElement>(id: string) => T,
    theme: theme as unknown as ThemeController,
  });
  return { session, ctx, host, theme, element };
}

describe("bench session", () => {
  beforeEach(() => {
    h.ctx = {} as MockContext;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("boots the demo path with schema-derived prefill", async () => {
    const { session, ctx } = setup();
    await session.boot();
    expect(ctx.engine.load).toHaveBeenCalledWith([]);
    expect(ctx.imports.restore).toHaveBeenCalledOnce();
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT *\nFROM Album\nLIMIT 10;");
    expect(ctx.journal.refresh).toHaveBeenCalledOnce();
    expect(ctx.ui.setBlocked).toHaveBeenNthCalledWith(1, true);
    expect(ctx.ui.setBlocked).toHaveBeenLastCalledWith(false);
  });

  it("shows a loading status during boot and Ready once it finishes", async () => {
    const gate = deferred();
    const { session, ctx } = setup();
    ctx.engine.load.mockImplementationOnce(() => gate.promise);

    const booting = session.boot();
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("Loading SQL engine…");

    gate.resolve();
    await booting;
    expect(ctx.ui.setStatus).toHaveBeenLastCalledWith("Ready");
  });

  it("restores a saved draft on boot and says so", async () => {
    const { openDraftStore } = await import("../src/bench-kit/draft");
    const store = await openDraftStore("draft-boot-test");
    await store.save({ sql: "SELECT 42", baseline: "SELECT 1" });

    const { session, ctx } = setup({ namespace: "draft-boot-test", sql: "SELECT 1" });
    await session.boot();

    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT 1");
    expect(ctx.editor.restoreDraft).toHaveBeenCalledWith("SELECT 42");
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("Restored your unfinished query");
  });

  it("boots a host dataset, seeds it, and updates the dataset chip", async () => {
    const { session, ctx, element } = setup({ dataset: "chinook" });
    ctx.fixture = { id: "chinook", title: "Chinook", sql: "CREATE TABLE t(x);" };
    await session.boot();
    expect(ctx.engine.load).toHaveBeenCalledWith(["CREATE TABLE t(x);"]);
    expect(ctx.imports.restore).toHaveBeenCalledOnce();
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
    expect(element("dataset-chip").textContent).toBe("Chinook · sample data");
    expect(element("dataset-chip").hidden).toBe(false);
  });

  it("shows fixture failures verbatim and other boot failures generically", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const fixtureFail = setup({ dataset: "missing" });
    fixtureFail.ctx.fetchError = new FixtureError("no such fixture");
    await fixtureFail.session.boot();
    expect(fixtureFail.ctx.ui.showBootError).toHaveBeenCalledWith("no such fixture");

    const genericFail = setup();
    genericFail.ctx.engine.load.mockRejectedValueOnce(new Error("boom"));
    await genericFail.session.boot();
    expect(genericFail.ctx.ui.showBootError).toHaveBeenCalledWith(
      expect.stringContaining("Setup failed: boom"),
    );
    expect(errorLog).toHaveBeenCalled();
  });

  it("enables Reset data only while the copy is dirty", async () => {
    const { session, ctx, element } = setup();
    await session.boot();
    const reset = element("reset-btn");
    expect(reset.disabled).toBe(true);

    await session.run("DELETE FROM t");
    expect(reset.disabled).toBe(false);

    await session.reset();
    expect(reset.disabled).toBe(true);
    expect(reset.title).toBe("Data is already fresh — nothing to restore");
    expect(ctx.engine.load).toHaveBeenLastCalledWith([]);
  });

  it("wires New query to clear the editor, results, and verdict", () => {
    const { element, ctx } = setup({}, "SELECT 1");

    element("new-query-btn").click();

    expect(ctx.editor.clear).toHaveBeenCalledOnce();
    expect(ctx.ui.clearResults).toHaveBeenCalledOnce();
    expect(ctx.ui.showVerdict).toHaveBeenCalledWith(undefined);
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("Ready for a new query");
    expect(element("editor").focus).toHaveBeenCalled();
  });

  it("clears the dirty state when recovery re-seeds the engine", async () => {
    const { session, ctx, element } = setup();
    await session.boot();
    await session.run("DELETE FROM t");
    expect(element("reset-btn").disabled).toBe(false);
    vi.clearAllMocks();
    ctx.ui.activeAction.mockReturnValue("run");

    element("run-btn").click();
    await until(() =>
      ctx.ui.setBlocked.mock.calls.some((call: unknown[]) => call[0] === false),
    );

    expect(element("reset-btn").disabled).toBe(true);
  });

  it("serializes a reset behind an in-flight boot change", async () => {
    const gate = deferred();
    const { session, ctx } = setup();
    ctx.engine.load.mockImplementationOnce(() => gate.promise);

    const booting = session.boot();
    const resetting = session.reset();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ctx.ui.setStatus).not.toHaveBeenCalledWith("Data is already fresh — nothing to restore");

    gate.resolve();
    await booting;
    await resetting;
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("Data is already fresh — nothing to restore");
  });

  it("recovers a dead engine after Stop and reports its own status", async () => {
    const { session, ctx, element } = setup();
    await session.boot();
    vi.clearAllMocks();
    ctx.ui.activeAction.mockReturnValue("run");

    element("run-btn").click();
    await until(
      () =>
        ctx.engine.respawn.mock.calls.length > 0 &&
        ctx.ui.setBlocked.mock.calls.some((call: unknown[]) => call[0] === false),
    );

    expect(ctx.engine.stop).toHaveBeenCalledOnce();
    expect(ctx.ui.showStopped).toHaveBeenCalledOnce();
    expect(ctx.engine.respawn).toHaveBeenCalledOnce();
    expect(ctx.engine.load).toHaveBeenCalledWith([]);
    expect(ctx.imports.restore).toHaveBeenCalledOnce();
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
    expect(ctx.ui.setStatus).toHaveBeenNthCalledWith(1, recoveryProgressMessage("stop"));
    expect(ctx.ui.setStatus).toHaveBeenLastCalledWith(recoveryDoneMessage("stop"));
    expect(ctx.ui.setBlocked).toHaveBeenNthCalledWith(1, true);
    expect(ctx.ui.setBlocked).toHaveBeenLastCalledWith(false);
  });

  it("runs SQL through the engine and journal, refreshing schema only for mutations", async () => {
    const { session, ctx } = setup();
    const outcome = { kind: "ok", columns: ["one"], rows: [[1]], ms: 1 };
    ctx.engine.run.mockResolvedValueOnce(outcome);

    const result = await session.run("SELECT 1", { actor: "agent" });

    expect(result).toBe(outcome);
    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT 1", { clearCaret: true });
    expect(ctx.engine.run).toHaveBeenCalledWith("SELECT 1");
    expect(ctx.journal.attempts.run).toHaveBeenCalledWith("SELECT 1", outcome, "agent");
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("Agent run — see the result above");
    expect(ctx.schema.refresh).not.toHaveBeenCalled();

    await session.run("CREATE TABLE t (x)");
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
  });

  it("delegates the remaining handle surface and switches datasets", async () => {
    const { session, ctx, theme, element } = setup();
    const next = { prompt: "One", test: { rows: [[1]] } };
    session.setProblem(next);
    expect(ctx.problem.set).toHaveBeenCalledWith(next);
    session.problem();
    expect(ctx.problem.current).toHaveBeenCalled();
    await session.exportMarkdown();
    expect(ctx.journal.exportMarkdown).toHaveBeenCalledOnce();
    await session.events();
    expect(ctx.journal.events).toHaveBeenCalledOnce();
    session.setTheme("dark");
    expect(theme.set).toHaveBeenCalledWith("dark");
    session.followHost();
    expect(theme.followHost).toHaveBeenCalledOnce();
    expect(session.tableCount).toBe(3);

    ctx.fixture = { id: "chinook", title: "Chinook", sql: "CREATE TABLE t(x);" };
    await expect(session.setDataset("chinook")).resolves.toBe("chinook");
    expect(element("dataset-chip").textContent).toBe("Chinook · sample data");
    expect(ctx.engine.load).toHaveBeenCalledWith(["CREATE TABLE t(x);"]);
    expect(ctx.imports.discard).toHaveBeenCalledOnce();
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
  });

  it("routes pending-work confirmations through the confirm dialog", async () => {
    const { session, ctx } = setup();
    await session.boot();
    ctx.fixture = { id: "ecommerce", title: "E-commerce", sql: "CREATE TABLE t(x);" };
    ctx.imports.names.mockReturnValue(["people"]);
    ctx.confirmDialog.ask.mockResolvedValue(false);
    await session.run("CREATE TABLE t (x)");
    ctx.engine.load.mockClear();

    await expect(session.setDataset("ecommerce")).resolves.toBe("empty");
    expect(ctx.confirmDialog.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Switch to E-commerce?",
        message: expect.stringContaining('Imported table "people" will be discarded.'),
      }),
    );
    expect(ctx.engine.load).not.toHaveBeenCalled();

    await expect(session.clearDataset()).resolves.toBe(false);
    expect(ctx.confirmDialog.ask).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Switch to no sample data?" }),
    );
    expect(ctx.engine.load).not.toHaveBeenCalled();
  });

  it("clears to no sample data and hides the dataset chip", async () => {
    const { session, ctx, element } = setup();
    ctx.fixture = { id: "chinook", title: "Chinook", sql: "CREATE TABLE t(x);" };
    await session.setDataset("chinook");
    expect(element("dataset-chip").hidden).toBe(false);

    await session.clearDataset();

    expect(ctx.engine.load).toHaveBeenLastCalledWith([]);
    expect(element("dataset-chip").hidden).toBe(true);
    expect(ctx.journal.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "empty" }),
    );
  });

  it("loads the empty-state sample through the dataset switch path", async () => {
    const { session, ctx, element } = setup();
    await session.boot();
    ctx.fixture = { id: "ecommerce", title: "E-commerce", sql: "CREATE TABLE t(x);" };

    element("empty-load-sample").click();
    await until(() => ctx.journal.recordEvent.mock.calls.length > 0);

    expect(ctx.engine.load).toHaveBeenLastCalledWith(["CREATE TABLE t(x);"]);
    expect(element("dataset-chip").textContent).toBe("E-commerce · sample data");
    expect(ctx.journal.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "ecommerce" }),
    );
  });

  it("focuses the editor on boot only when autofocus is opted in", async () => {
    const body = {};
    vi.stubGlobal("document", { activeElement: body, body });
    const { session, element } = setup({ autofocus: true });
    await session.boot();
    expect(element("editor").focus).toHaveBeenCalledWith({ preventScroll: true });
    vi.unstubAllGlobals();
  });

  it("disposes modules, host chrome, and workers", () => {
    const { session, ctx, host, theme } = setup();
    host.dataset.theme = "dark";
    session.dispose();
    expect(theme.dispose).toHaveBeenCalledOnce();
    expect(ctx.views.dispose).toHaveBeenCalledOnce();
    expect(ctx.imports.dispose).toHaveBeenCalledOnce();
    expect(ctx.confirmDialog.dispose).toHaveBeenCalledOnce();
    expect(ctx.tablePreview.dispose).toHaveBeenCalledOnce();
    expect(ctx.engine.dispose).toHaveBeenCalledOnce();
    expect(ctx.csv.dispose).toHaveBeenCalledOnce();
    expect(host.classList.remove).toHaveBeenCalledWith("bench", "dragging");
    expect(host.dataset).toEqual({});
    expect(host.innerHTML).toBe("");
  });
});
