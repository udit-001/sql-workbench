export interface DatasetControlsOptions {
  datasetChip: HTMLElement;
  resetButton: HTMLButtonElement;
  emptyLoadButton: HTMLButtonElement;
  onReset(): void;
  onEmptyLoad(): void;
}

export interface DatasetControls {
  showDataset(title: string): void;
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
