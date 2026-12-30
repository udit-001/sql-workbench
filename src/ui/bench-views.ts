import { currentViewState, viewAfterCompletion, type ViewState } from "../bench-kit/view-state";

export interface BenchViewsOptions {
  host: HTMLElement;
  $: <T extends HTMLElement>(id: string) => T;
  onHistoryView(): void;
  onDiagramView(): void;
}

export interface BenchViews {
  select(view: string): void;
  showResultsAfterCompletion(): void;
  dispose(): void;
}

export function createBenchViews(options: BenchViewsOptions): BenchViews {
  const { host, $ } = options;
  const mobileMedia = window.matchMedia("(max-width: 720px)");
  const viewState = () => currentViewState(host, !mobileMedia.matches);

  function applyPanes(state: ViewState): void {
    $("results").classList.toggle("on", state.results);
    $("diagram-pane").classList.toggle("on", state.diagram);
    $("history-pane").classList.toggle("on", state.history);
  }
  function syncPanes(): void {
    applyPanes(viewState());
  }
  const onViewInputChange = (): void => syncPanes();
  mobileMedia.addEventListener("change", onViewInputChange);
  const modeObserver = new MutationObserver(onViewInputChange);
  modeObserver.observe(host, { attributes: true, attributeFilter: ["data-mode"] });
  syncPanes();

  function applyView(view: string, active: Element): void {
    host.dataset.view = view;
    const state = viewState();
    if (state.history) options.onHistoryView();
    $("tab-results").classList.toggle("on", state.resultsTab);
    $("tab-diagram").classList.toggle("on", state.diagramTab);
    $("tab-history").classList.toggle("on", state.historyTab);
    for (const tab of ["tab-results", "tab-diagram", "tab-history"]) {
      $(tab).setAttribute("aria-selected", String($(tab).classList.contains("on")));
    }
    applyPanes(state);
    if (state.diagram) options.onDiagramView();
    for (const other of host.querySelectorAll("[data-seg]")) {
      other.classList.toggle("on", other === active);
    }
  }

  function select(view: string): void {
    applyView(view, host.querySelector(`[data-seg="${view}"]`) ?? host);
  }

  function showResultsAfterCompletion(): void {
    const next = viewAfterCompletion(host, !mobileMedia.matches);
    if (!next) return;
    applyView(next, host.querySelector('[data-seg="results"]') ?? host);
  }

  for (const button of host.querySelectorAll<HTMLButtonElement>("[data-seg]")) {
    button.addEventListener("click", () => applyView(button.dataset.seg ?? "query", button));
  }
  $("tab-results").addEventListener("click", (e) => {
    const seg = host.querySelector('[data-seg="results"]');
    applyView("results", seg ?? (e.currentTarget as Element));
  });
  $("tab-diagram").addEventListener("click", (e) => {
    const seg = host.querySelector('[data-seg="diagram"]');
    applyView("diagram", seg ?? (e.currentTarget as Element));
  });
  $("tab-history").addEventListener("click", (e) => {
    const seg = host.querySelector('[data-seg="history"]');
    applyView("history", seg ?? (e.currentTarget as Element));
  });

  return {
    select,
    showResultsAfterCompletion,
    dispose() {
      mobileMedia.removeEventListener("change", onViewInputChange);
      modeObserver.disconnect();
    },
  };
}
