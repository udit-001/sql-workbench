import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDatasetController, type DatasetControllerOptions } from "../src/app/dataset-controller";
import { createSessionState } from "../src/app/session-state";
import { loadSchema } from "../src/bench-kit/schema";

const fetchMock = vi.hoisted(() => ({ fetchDataset: vi.fn() }));

vi.mock("../src/bench-kit/schema", () => ({
  loadSchema: vi.fn(async () => []),
}));
vi.mock("../src/bench-kit/fixture", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/bench-kit/fixture")>();
  return { ...actual, fetchDataset: fetchMock.fetchDataset };
});

const bookshop = {
  id: "bookshop",
  kind: "sqlite-dataset" as const,
  version: 1 as const,
  title: "Bookshop",
  sql: "CREATE TABLE books (title TEXT);",
};

function setup() {
  const statuses: string[] = [];
  const state = createSessionState({
    setStatus: (message) => statuses.push(message),
    notice: () => "",
  });
  const bench = {
    dirty: false,
    get dirtySinceSeed() {
      return this.dirty;
    },
    markSeeded: vi.fn(function (this: { dirty: boolean }) {
      this.dirty = false;
    }),
  };
  const engine = {
    dead: false,
    load: vi.fn(async () => {}),
  };
  const editor = {
    value: "",
    baseline: "",
    modified: false,
    setValue: vi.fn(),
    clear: vi.fn(),
    replaceText: vi.fn(),
    restoreDraft: vi.fn(),
    refreshHighlight: vi.fn(),
    insertIdentifier: vi.fn(),
    onChange: vi.fn(() => vi.fn()),
  };
  const problem = { set: vi.fn(), current: vi.fn(() => null) };
  const ui = { showBootError: vi.fn(), clearResults: vi.fn() };
  const controls = {
    showDataset: vi.fn(),
    hideDataset: vi.fn(),
    setResetBusy: vi.fn(),
  };
  const recordEvent = vi.fn(async () => {});
  const imports = {
    restore: vi.fn(async () => {}),
    discard: vi.fn(async () => {}),
    names: vi.fn((): string[] => []),
  };
  const schema = { refresh: vi.fn(async () => {}) };
  const confirmSwitch = vi.fn(async () => true);
  const recoverEngine = vi.fn(async () => {});
  const controller = createDatasetController({
    engine: engine as unknown as DatasetControllerOptions["engine"],
    state,
    bench: bench as unknown as DatasetControllerOptions["bench"],
    editor,
    problem: problem as unknown as DatasetControllerOptions["problem"],
    ui,
    controls,
    imports,
    schema,
    confirmSwitch,
    recordEvent,
    recoverEngine,
  });
  return {
    controller,
    dataset: state.dataset,
    statuses,
    bench,
    engine,
    editor,
    problem,
    controls,
    imports,
    schema,
    confirmSwitch,
    recordEvent,
    recoverEngine,
    ui,
  };
}

beforeEach(() => {
  fetchMock.fetchDataset.mockReset();
  vi.mocked(loadSchema).mockReset();
  vi.mocked(loadSchema).mockResolvedValue([]);
});

describe("dataset controller", () => {
  it("loads a dataset, restores matching imports, refreshes schema, and shows the chip", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"], {
      starterQuery: "SELECT * FROM t;",
    });
    expect(ctx.dataset.current).toEqual({
      id: "demo",
      title: "Demo",
      seedStatements: ["CREATE TABLE t(x);"],
    });
    expect(ctx.imports.restore).toHaveBeenCalledOnce();
    expect(ctx.imports.discard).not.toHaveBeenCalled();
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
    expect(ctx.controls.showDataset).toHaveBeenCalledWith("Demo");
    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT * FROM t;");
  });

  it("refuses to reset clean data and resets dirty data through the journal, restoring imports", async () => {
    const ctx = setup();
    await ctx.controller.reset();
    expect(ctx.statuses).toContain("Data is already fresh — nothing to restore");
    expect(ctx.engine.load).not.toHaveBeenCalled();

    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.bench.dirty = true;
    ctx.controls.setResetBusy.mockClear();
    await ctx.controller.reset();
    expect(ctx.engine.load).toHaveBeenLastCalledWith(["CREATE TABLE t(x);"]);
    expect(ctx.imports.restore).toHaveBeenCalledTimes(2);
    expect(ctx.imports.discard).not.toHaveBeenCalled();
    expect(ctx.schema.refresh).toHaveBeenCalledTimes(2);
    expect(ctx.bench.markSeeded).toHaveBeenCalledOnce();
    expect(ctx.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "demo" }),
    );
    expect(ctx.statuses).toContain("Sample data restored");
    expect(ctx.ui.clearResults).toHaveBeenCalledOnce();
    expect(ctx.controls.setResetBusy).toHaveBeenNthCalledWith(1, true);
    expect(ctx.controls.setResetBusy).toHaveBeenLastCalledWith(false);
  });

  it("hands engine failures during reset to recovery and clears the busy state", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.bench.dirty = true;
    ctx.engine.load.mockRejectedValueOnce({ toString: () => "worker died" });
    ctx.engine.dead = true;
    await ctx.controller.reset();
    expect(ctx.recoverEngine).toHaveBeenCalledOnce();
    expect(ctx.controls.setResetBusy).toHaveBeenLastCalledWith(false);
  });

  it("switches datasets with no pending work without asking, discards imports, and never restores", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    fetchMock.fetchDataset.mockResolvedValue(bookshop);
    vi.mocked(loadSchema).mockResolvedValueOnce([
      { name: "books", columns: [] } as unknown as Awaited<ReturnType<typeof loadSchema>>[number],
    ]);
    ctx.controls.showDataset.mockClear();
    ctx.editor.setValue.mockClear();
    ctx.recordEvent.mockClear();

    await expect(ctx.controller.setDataset("bookshop")).resolves.toBe("bookshop");

    expect(ctx.confirmSwitch).not.toHaveBeenCalled();
    expect(ctx.imports.discard).toHaveBeenCalledOnce();
    expect(ctx.imports.restore).toHaveBeenCalledOnce();
    expect(ctx.engine.load).toHaveBeenLastCalledWith(["CREATE TABLE books (title TEXT);"]);
    expect(ctx.schema.refresh).toHaveBeenCalledTimes(2);
    expect(ctx.controls.showDataset).toHaveBeenCalledWith("Bookshop");
    expect(ctx.problem.set).toHaveBeenCalledWith(null);
    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT *\nFROM books\nLIMIT 10;");
    expect(ctx.bench.markSeeded).toHaveBeenCalled();
    expect(ctx.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "bookshop" }),
    );
    expect(ctx.statuses.at(-1)).toBe("Loaded Bookshop");
    expect(ctx.ui.clearResults).toHaveBeenCalledOnce();
  });

  it("asks for confirmation with the pending work and switches when accepted", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    fetchMock.fetchDataset.mockResolvedValue(bookshop);
    ctx.bench.dirty = true;
    ctx.editor.modified = true;
    ctx.imports.names.mockReturnValue(["people"]);
    ctx.confirmSwitch.mockResolvedValue(true);

    await expect(ctx.controller.setDataset("bookshop")).resolves.toBe("bookshop");

    expect(ctx.confirmSwitch).toHaveBeenCalledWith({
      title: "Switch to Bookshop?",
      message:
        'Imported table "people" will be discarded. Table and data changes will be lost. The SQL in the editor will be discarded.',
      confirmLabel: "Discard and switch",
    });
    expect(ctx.imports.discard).toHaveBeenCalledOnce();
    expect(ctx.engine.load).toHaveBeenLastCalledWith(["CREATE TABLE books (title TEXT);"]);
  });

  it("leaves the current dataset untouched and resolves its id when a switch is cancelled", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    fetchMock.fetchDataset.mockResolvedValue(bookshop);
    ctx.editor.modified = true;
    ctx.confirmSwitch.mockResolvedValue(false);
    ctx.engine.load.mockClear();
    ctx.editor.setValue.mockClear();
    ctx.recordEvent.mockClear();
    ctx.controls.showDataset.mockClear();

    await expect(ctx.controller.setDataset("bookshop")).resolves.toBe("demo");

    expect(ctx.confirmSwitch).toHaveBeenCalledOnce();
    expect(ctx.imports.discard).not.toHaveBeenCalled();
    expect(ctx.engine.load).not.toHaveBeenCalled();
    expect(ctx.editor.setValue).not.toHaveBeenCalled();
    expect(ctx.controls.showDataset).not.toHaveBeenCalled();
    expect(ctx.recordEvent).not.toHaveBeenCalled();
    expect(ctx.ui.clearResults).not.toHaveBeenCalled();
    expect(ctx.dataset.current.id).toBe("demo");
  });

  it("switches to no sample data, discards imports, hides the chip, and journals the reset", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.controls.hideDataset.mockClear();
    ctx.editor.setValue.mockClear();
    ctx.recordEvent.mockClear();

    await expect(ctx.controller.clearDataset()).resolves.toBe(true);

    expect(ctx.dataset.current).toEqual({ id: "empty", title: "Empty", seedStatements: [] });
    expect(ctx.engine.load).toHaveBeenLastCalledWith([]);
    expect(ctx.imports.restore).toHaveBeenCalledOnce();
    expect(ctx.imports.discard).toHaveBeenCalledOnce();
    expect(ctx.schema.refresh).toHaveBeenCalledTimes(2);
    expect(ctx.controls.hideDataset).toHaveBeenCalledOnce();
    expect(ctx.problem.set).toHaveBeenCalledWith(null);
    expect(ctx.editor.setValue).toHaveBeenCalledWith("");
    expect(ctx.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "empty" }),
    );
    expect(ctx.statuses.at(-1)).toBe("Switched to no sample data");
    expect(ctx.ui.clearResults).toHaveBeenCalledOnce();
  });

  it("cancels clearing to no sample data and resolves false", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.bench.dirty = true;
    ctx.confirmSwitch.mockResolvedValue(false);
    ctx.engine.load.mockClear();
    ctx.recordEvent.mockClear();
    ctx.controls.hideDataset.mockClear();

    await expect(ctx.controller.clearDataset()).resolves.toBe(false);

    expect(ctx.confirmSwitch).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Switch to no sample data?" }),
    );
    expect(ctx.imports.discard).not.toHaveBeenCalled();
    expect(ctx.engine.load).not.toHaveBeenCalled();
    expect(ctx.controls.hideDataset).not.toHaveBeenCalled();
    expect(ctx.recordEvent).not.toHaveBeenCalled();
    expect(ctx.ui.clearResults).not.toHaveBeenCalled();
    expect(ctx.dataset.current.id).toBe("demo");
  });
});
