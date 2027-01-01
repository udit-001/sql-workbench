import { describe, expect, it, vi } from "vitest";
import { createDatasetControls } from "../src/ui/dataset-controls";
import { FakeDocument } from "./import-dom";

function setup() {
  const doc = new FakeDocument();
  const datasetChip = doc.createElement();
  const resetButton = doc.createElement();
  const cardResetButton = doc.createElement();
  const emptyLoadButton = doc.createElement();
  const onReset = vi.fn();
  const onEmptyLoad = vi.fn();
  const controls = createDatasetControls({
    datasetChip: datasetChip as unknown as HTMLElement,
    resetButton: resetButton as unknown as HTMLButtonElement,
    cardResetButton: cardResetButton as unknown as HTMLButtonElement,
    emptyLoadButton: emptyLoadButton as unknown as HTMLButtonElement,
    onReset,
    onEmptyLoad,
  });
  return { controls, datasetChip, resetButton, cardResetButton, emptyLoadButton, onReset, onEmptyLoad };
}

describe("dataset controls adapter", () => {
  it("shows and hides the dataset chip with the title", () => {
    const ctx = setup();
    ctx.datasetChip.hidden = true;
    ctx.controls.setResetAvailable(true);

    ctx.controls.showDataset("Chinook");

    expect(ctx.datasetChip.textContent).toBe("Chinook · sample data");
    expect(ctx.datasetChip.hidden).toBe(false);
    expect(ctx.resetButton.title).toBe("Restore the original Chinook sample data");

    ctx.controls.hideDataset();

    expect(ctx.datasetChip.textContent).toBe("");
    expect(ctx.datasetChip.hidden).toBe(true);
    expect(ctx.resetButton.title).toBe("Reset to an empty database — saved CSV imports stay");
  });

  it("keeps Reset disabled with the fresh-data reason until there is data to restore", () => {
    const ctx = setup();
    expect(ctx.resetButton.disabled).toBe(true);
    expect(ctx.resetButton.title).toBe("Data is already fresh — nothing to restore");

    ctx.controls.showDataset("Chinook");
    expect(ctx.resetButton.disabled).toBe(true);
    expect(ctx.resetButton.title).toBe("Data is already fresh — nothing to restore");

    ctx.controls.setResetAvailable(true);
    expect(ctx.resetButton.disabled).toBe(false);
    expect(ctx.resetButton.title).toBe("Restore the original Chinook sample data");

    ctx.controls.setResetAvailable(false);
    expect(ctx.resetButton.disabled).toBe(true);
    expect(ctx.resetButton.title).toBe("Data is already fresh — nothing to restore");
  });

  it("toggles the reset button busy state while available", () => {
    const ctx = setup();
    ctx.controls.setResetAvailable(true);

    ctx.controls.setResetBusy(true);
    expect(ctx.resetButton.disabled).toBe(true);

    ctx.controls.setResetBusy(false);
    expect(ctx.resetButton.disabled).toBe(false);

    ctx.controls.setResetBusy(true);
    ctx.controls.setResetAvailable(false);
    ctx.controls.setResetBusy(false);
    expect(ctx.resetButton.disabled).toBe(true);
  });

  it("forwards reset and empty-load clicks and removes listeners on dispose", () => {
    const ctx = setup();
    ctx.controls.setResetAvailable(true);

    ctx.resetButton.click();
    ctx.cardResetButton.click();
    ctx.emptyLoadButton.click();
    expect(ctx.onReset).toHaveBeenCalledTimes(2);
    expect(ctx.onEmptyLoad).toHaveBeenCalledOnce();

    ctx.controls.dispose();
    ctx.resetButton.click();
    ctx.cardResetButton.click();
    ctx.emptyLoadButton.click();
    expect(ctx.onReset).toHaveBeenCalledTimes(2);
    expect(ctx.onEmptyLoad).toHaveBeenCalledOnce();
  });
});
