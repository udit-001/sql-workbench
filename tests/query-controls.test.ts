import { describe, expect, it, vi } from "vitest";
import type { SqlEditor } from "../src/ui/sql-editor";
import { createQueryControls } from "../src/ui/query-controls";
import { FakeDocument } from "./import-dom";

function setup(options: { hasProblem?: boolean; modalOpen?: boolean } = {}) {
  const doc = new FakeDocument();
  const host = doc.createElement();
  const runButton = doc.createElement();
  const checkButton = doc.createElement();
  const run = vi.fn();
  const check = vi.fn();
  const stop = vi.fn();
  const editor = { value: "SELECT 1" } as unknown as SqlEditor;
  const state = { active: null as "run" | "check" | null };
  const controls = createQueryControls({
    host: host as unknown as HTMLElement,
    editor,
    runButton: runButton as unknown as HTMLButtonElement,
    checkButton: checkButton as unknown as HTMLButtonElement,
    activeAction: () => state.active,
    isModalOpen: () => options.modalOpen ?? false,
    hasProblem: () => options.hasProblem ?? false,
    run,
    check,
    stop,
  });
  return {
    controls,
    host,
    runButton,
    checkButton,
    run,
    check,
    stop,
    setActive(action: "run" | "check" | null) {
      state.active = action;
    },
  };
}

function keydown(overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    ctrlKey: true,
    metaKey: false,
    shiftKey: false,
    key: "Enter",
    preventDefault: vi.fn(),
    ...overrides,
  } as unknown as KeyboardEvent;
}

describe("query controls adapter", () => {
  it("routes button clicks to run and check with the editor value", () => {
    const ctx = setup();

    ctx.runButton.click();
    ctx.checkButton.click();

    expect(ctx.run).toHaveBeenCalledWith("SELECT 1");
    expect(ctx.check).toHaveBeenCalledWith("SELECT 1");
  });

  it("stops the active action when its button is clicked again", () => {
    const ctx = setup();
    ctx.setActive("run");
    ctx.runButton.click();
    expect(ctx.stop).toHaveBeenCalledOnce();
    expect(ctx.run).not.toHaveBeenCalled();

    ctx.setActive("check");
    ctx.checkButton.click();
    expect(ctx.stop).toHaveBeenCalledTimes(2);
    expect(ctx.check).not.toHaveBeenCalled();
  });

  it("skips the check button when disabled", () => {
    const ctx = setup();
    ctx.checkButton.disabled = true;

    ctx.checkButton.click();

    expect(ctx.check).not.toHaveBeenCalled();
  });

  it("skips the Run button when disabled", () => {
    const ctx = setup();
    ctx.runButton.disabled = true;

    ctx.runButton.click();

    expect(ctx.run).not.toHaveBeenCalled();
  });

  it("routes Ctrl/Meta+Enter to run and Shift+Enter to check", () => {
    const ctx = setup({ hasProblem: true });
    const runKey = keydown();
    const checkKey = keydown({ shiftKey: true });
    const metaKey = keydown({ ctrlKey: false, metaKey: true });

    ctx.host.dispatch("keydown", runKey);
    ctx.host.dispatch("keydown", checkKey);
    ctx.host.dispatch("keydown", metaKey);

    expect(ctx.run).toHaveBeenCalledTimes(2);
    expect(ctx.run).toHaveBeenCalledWith("SELECT 1");
    expect(ctx.check).toHaveBeenCalledOnce();
    expect(runKey.preventDefault).toHaveBeenCalledOnce();
    expect(checkKey.preventDefault).toHaveBeenCalledOnce();
    expect(metaKey.preventDefault).toHaveBeenCalledOnce();
  });

  it("ignores shortcuts while the import modal is open or the shortcut is unavailable", () => {
    const modal = setup({ modalOpen: true });
    modal.host.dispatch("keydown", keydown());
    expect(modal.run).not.toHaveBeenCalled();

    const noProblem = setup();
    noProblem.host.dispatch("keydown", keydown({ shiftKey: true }));
    expect(noProblem.check).not.toHaveBeenCalled();

    const busy = setup();
    busy.runButton.disabled = true;
    const event = keydown();
    busy.host.dispatch("keydown", event);
    expect(busy.run).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("ignores shortcuts while a query is running", () => {
    const ctx = setup({ hasProblem: true });
    ctx.setActive("run");
    const event = keydown();

    ctx.host.dispatch("keydown", event);

    expect(ctx.run).not.toHaveBeenCalled();
    expect(ctx.check).not.toHaveBeenCalled();
    expect(ctx.stop).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("removes every listener on dispose", () => {
    const ctx = setup();
    ctx.controls.dispose();

    ctx.runButton.click();
    ctx.checkButton.click();
    ctx.host.dispatch("keydown", keydown());

    expect(ctx.run).not.toHaveBeenCalled();
    expect(ctx.check).not.toHaveBeenCalled();
    expect(ctx.stop).not.toHaveBeenCalled();
  });
});
