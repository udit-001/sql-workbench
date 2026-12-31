export interface EmptyStateView {
  setTableCount(count: number): void;
  setResultsPresent(present: boolean): void;
  dispose(): void;
}

export function createEmptyStateView(host: HTMLElement, emptyState: HTMLElement): EmptyStateView {
  let tableCount: number | null = null;
  let resultsPresent = false;

  function sync(): void {
    const visible = tableCount === 0 && !resultsPresent;
    emptyState.hidden = !visible;
    if (visible) host.dataset.empty = "true";
    else delete host.dataset.empty;
  }

  sync();

  return {
    setTableCount(count) {
      tableCount = count;
      sync();
    },
    setResultsPresent(present) {
      resultsPresent = present;
      sync();
    },
    dispose() {
      delete host.dataset.empty;
    },
  };
}
