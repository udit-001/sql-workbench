import { describe, expect, it, vi } from "vitest";
import { createDatasetController, type DatasetControllerOptions } from "../src/app/dataset-controller";
import { createSessionState } from "../src/app/session-state";
import { DEMO_DATASET } from "../src/demo-dataset";

function fakeElement() {
  return {
    textContent: "",
    hidden: true,
    disabled: false,
    addEventListener: vi.fn(),
  };
}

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
  const datasetChip = fakeElement();
  const resetButton = fakeElement();
  const emptyLoadButton = fakeElement();
  const events: unknown[] = [];
  const recordEvent = vi.fn(async (event: unknown) => {
    events.push(event);
  });
  const imports = {
    replay: vi.fn(async () => {}),
    notice: vi.fn(() => ""),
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
    datasetChip: datasetChip as unknown as HTMLElement,
    resetButton: resetButton as unknown as HTMLButtonElement,
    emptyLoadButton: emptyLoadButton as unknown as HTMLButtonElement,
    imports,
    schema,
    recordEvent,
    recoverEngine,
  });
  return {
    controller,
    state,
    dataset: state.dataset,
    statuses,
    bench,
    engine,
    editor,
    problem,
    ui,
    datasetChip,
    resetButton,
    emptyLoadButton,
    imports,
    schema,
    recordEvent,
    recoverEngine,
    events,
  };
}

describe("dataset controller", () => {
  it("loads a dataset, replays imports, refreshes schema, and updates the chip", async () => {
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
    expect(ctx.schema.refresh).toHaveBeenCalledWith("Demo");
    expect(ctx.datasetChip.textContent).toBe("Demo · sample data");
    expect(ctx.datasetChip.hidden).toBe(false);
    expect(ctx.editor.setValue).toHaveBeenCalledWith("SELECT * FROM t;");
  });

  it("refuses to reset clean data and resets dirty data through the journal", async () => {
    const ctx = setup();
    await ctx.controller.reset();
    expect(ctx.statuses).toContain("Data is already fresh — nothing to restore");
    expect(ctx.engine.load).not.toHaveBeenCalled();

    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.bench.dirty = true;
    await ctx.controller.reset();
    expect(ctx.engine.load).toHaveBeenLastCalledWith(["CREATE TABLE t(x);"]);
    expect(ctx.imports.replay).toHaveBeenCalledTimes(2);
    expect(ctx.schema.refresh).toHaveBeenLastCalledWith("Demo");
    expect(ctx.bench.markSeeded).toHaveBeenCalledOnce();
    expect(ctx.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "dataset-reset", fixture: "demo" }),
    );
    expect(ctx.statuses).toContain("Sample data restored");
    expect(ctx.resetButton.disabled).toBe(false);
  });

  it("hands engine failures during reset to recovery", async () => {
    const ctx = setup();
    await ctx.controller.loadDataset("demo", "Demo", ["CREATE TABLE t(x);"]);
    ctx.bench.dirty = true;
    ctx.engine.load.mockRejectedValueOnce({ toString: () => "worker died" });
    ctx.engine.dead = true;
    await ctx.controller.reset();
    expect(ctx.recoverEngine).toHaveBeenCalledOnce();
    expect(ctx.resetButton.disabled).toBe(false);
  });

  it("loads the demo dataset from the empty-state button", async () => {
    const ctx = setup();
    const click = ctx.emptyLoadButton.addEventListener.mock.calls.find(
      ([type]) => type === "click",
    )?.[1] as (() => void) | undefined;
    expect(click).toBeTypeOf("function");
    click?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ctx.dataset.current.id).toBe("demo");
    expect(ctx.editor.setValue).toHaveBeenCalledWith(DEMO_DATASET.sampleQuery);
    expect(ctx.statuses).toContain("Sample dataset loaded");
  });
});
