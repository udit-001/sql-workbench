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
