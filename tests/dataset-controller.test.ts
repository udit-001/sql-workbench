import { describe, expect, it, vi } from "vitest";
import { createDatasetController, type DatasetControllerOptions } from "../src/app/dataset-controller";
import { createSessionState } from "../src/app/session-state";
import { DEMO_DATASET } from "../src/demo-dataset";

vi.mock("../src/bench-kit/schema", () => ({
  loadSchema: vi.fn(async () => []),
}));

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
    setValue: vi.fn(),
    refreshHighlight: vi.fn(),
    insertIdentifier: vi.fn(),
  };
  const problem = { set: vi.fn(), current: vi.fn(() => null) };
  const ui = { showBootError: vi.fn() };
  const controls = {
    showDataset: vi.fn(),
    hideDataset: vi.fn(),
    setResetBusy: vi.fn(),
  };
  const recordEvent = vi.fn(async () => {});
  const imports = {
    replay: vi.fn(async () => {}),
  };
  const schema = { refresh: vi.fn(async () => {}) };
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
    recordEvent,
    recoverEngine,
  };
}

describe("dataset controller", () => {
  it("loads a dataset, replays imports, refreshes schema, and shows the chip", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"], {
      starterQuery: "SELECT * FROM t;",
    });
    expect(ctx.dataset.current).toEqual({
      id: "demo",
      title: "Demo",
      seedStatements: ["CREATE TABLE t(x);"],
    });
    expect(ctx.imports.replay).toHaveBeenCalledOnce();
    expect(ctx.schema.refresh).toHaveBeenCalledOnce();
    expect(ctx.controls.showDataset).toHaveBeenCalledWith("Demo");
    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT * FROM t;");
  });

  it("refuses to reset clean data and resets dirty data through the journal", async () => {
    const ctx = setup();
    await ctx.controller.reset();
    expect(ctx.statuses).toContain("Data is already fresh — nothing to restore");
    expect(ctx.engine.load).not.toHaveBeenCalled();

    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.bench.dirty = true;
    ctx.controls.setResetBusy.mockClear();
    await ctx.controller.reset();
    expect(ctx.engine.load).toHaveBeenLastCalledWith(["CREATE TABLE t(x);"]);
    expect(ctx.imports.replay).toHaveBeenCalledTimes(2);
    expect(ctx.schema.refresh).toHaveBeenCalledTimes(2);
    expect(ctx.bench.markSeeded).toHaveBeenCalledOnce();
    expect(ctx.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "demo" }),
    );
    expect(ctx.statuses).toContain("Sample data restored");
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

  it("loads the demo dataset through loadDemo", async () => {
    const ctx = setup();
    await ctx.controller.loadDemo();
    expect(ctx.dataset.current.id).toBe("demo");
    expect(ctx.engine.load).toHaveBeenCalledWith(DEMO_DATASET.statements);
    expect(ctx.editor.setValue).toHaveBeenCalledWith(DEMO_DATASET.sampleQuery);
    expect(ctx.statuses).toContain("Sample dataset loaded");
  });

  it("switches to no sample data, replays imports, hides the chip, and journals the reset", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.controls.hideDataset.mockClear();
    ctx.editor.setValue.mockClear();

    await ctx.controller.clearDataset();

    expect(ctx.dataset.current).toEqual({ id: "empty", title: "Empty", seedStatements: [] });
    expect(ctx.engine.load).toHaveBeenLastCalledWith([]);
    expect(ctx.imports.replay).toHaveBeenCalledTimes(2);
    expect(ctx.schema.refresh).toHaveBeenCalledTimes(2);
    expect(ctx.controls.hideDataset).toHaveBeenCalledOnce();
    expect(ctx.problem.set).toHaveBeenCalledWith(null);
    expect(ctx.editor.setValue).toHaveBeenCalledWith("");
    expect(ctx.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "empty" }),
    );
    expect(ctx.statuses).toContain("Switched to no sample data");
  });
});
