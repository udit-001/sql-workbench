export interface ViewOptions {
  desktop: boolean;
  card: boolean;
}

export interface ViewState {
  results: boolean;
  diagram: boolean;
  history: boolean;
  resultsTab: boolean;
  diagramTab: boolean;
  historyTab: boolean;
}

export function selectView(view: string, options: ViewOptions): ViewState {
  const isDiagram = view === "diagram";
  const isHistory = view === "history";
  return {
    results: !isDiagram && !isHistory && (view === "results" || options.desktop || options.card),
    diagram: isDiagram,
    history: isHistory,
    resultsTab: !isDiagram && !isHistory,
    diagramTab: isDiagram,
    historyTab: isHistory,
  };
}

export interface ViewHost {
  dataset: { view?: string; mode?: string };
}

export function currentViewState(host: ViewHost, desktop: boolean): ViewState {
  return selectView(host.dataset.view ?? "query", {
    desktop,
    card: host.dataset.mode === "card",
  });
}

/** The view a completed Run/Check should switch to, or null when the
    current view already shows results. Desktop and card show results
    beside the editor; mobile only shows them in the results view. */
export function viewAfterCompletion(host: ViewHost, desktop: boolean): string | null {
  if (desktop) return null;
  return currentViewState(host, desktop).results ? null : "results";
}
