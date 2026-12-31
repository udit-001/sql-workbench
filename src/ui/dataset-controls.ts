export interface DatasetControlsOptions {
  datasetChip: HTMLElement;
  resetButton: HTMLButtonElement;
  emptyLoadButton: HTMLButtonElement;
  onReset(): void;
  onEmptyLoad(): void;
}

export interface DatasetControls {
  showDataset(title: string): void;
  hideDataset(): void;
  setResetBusy(busy: boolean): void;
  dispose(): void;
}

export function createDatasetControls(options: DatasetControlsOptions): DatasetControls {
  const { datasetChip, resetButton, emptyLoadButton } = options;

  resetButton.addEventListener("click", options.onReset);
  emptyLoadButton.addEventListener("click", options.onEmptyLoad);

  return {
    showDataset(title) {
      datasetChip.textContent = `${title} · sample data`;
      datasetChip.hidden = false;
      resetButton.title = `Restore the original ${title} sample data`;
    },
    hideDataset() {
      datasetChip.textContent = "";
      datasetChip.hidden = true;
      resetButton.title = "Reset to an empty database — saved CSV imports stay";
    },
    setResetBusy(busy) {
      resetButton.disabled = busy;
    },
    dispose() {
      resetButton.removeEventListener("click", options.onReset);
      emptyLoadButton.removeEventListener("click", options.onEmptyLoad);
    },
  };
}
