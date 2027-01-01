export const FRESH_DATA_MESSAGE = "Data is already fresh — nothing to restore";

export interface DatasetControlsOptions {
  datasetChip: HTMLElement;
  resetButton: HTMLButtonElement;
  cardResetButton?: HTMLButtonElement;
  emptyLoadButton: HTMLButtonElement;
  onReset(): void;
  onEmptyLoad(): void;
}

export interface DatasetControls {
  showDataset(title: string): void;
  hideDataset(): void;
  setResetBusy(busy: boolean): void;
  setResetAvailable(available: boolean): void;
  dispose(): void;
}

export function createDatasetControls(options: DatasetControlsOptions): DatasetControls {
  const { datasetChip, resetButton, cardResetButton, emptyLoadButton } = options;
  const resetButtons = cardResetButton ? [resetButton, cardResetButton] : [resetButton];
  const EMPTY_DESCRIPTION = "Reset to an empty database — saved CSV imports stay";
  let busy = false;
  let available = false;
  let description = EMPTY_DESCRIPTION;

  function syncResetButton(): void {
    for (const button of resetButtons) {
      button.disabled = busy || !available;
      button.title = available ? description : FRESH_DATA_MESSAGE;
    }
  }

  for (const button of resetButtons) button.addEventListener("click", options.onReset);
  emptyLoadButton.addEventListener("click", options.onEmptyLoad);
  syncResetButton();

  return {
    showDataset(title) {
      datasetChip.textContent = `${title} · sample data`;
      datasetChip.hidden = false;
      description = `Restore the original ${title} sample data`;
      syncResetButton();
    },
    hideDataset() {
      datasetChip.textContent = "";
      datasetChip.hidden = true;
      description = EMPTY_DESCRIPTION;
      syncResetButton();
    },
    setResetBusy(nextBusy) {
      busy = nextBusy;
      syncResetButton();
    },
    setResetAvailable(nextAvailable) {
      available = nextAvailable;
      syncResetButton();
    },
    dispose() {
      for (const button of resetButtons) button.removeEventListener("click", options.onReset);
      emptyLoadButton.removeEventListener("click", options.onEmptyLoad);
    },
  };
}
