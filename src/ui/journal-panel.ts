import { createJournalSession, type JournalSession } from "../bench-kit/journal-session";
import { openJournal } from "../bench-kit/journal-idb";
import type { WorkbenchEvent } from "../bench-kit/journal";
import { HistoryTab } from "./history-tab";

export interface JournalPanelOptions {
  namespace?: string | undefined;
  list: HTMLElement;
  count: HTMLElement;
  empty: HTMLElement;
  exportButton: HTMLButtonElement;
  datasetId(): string;
  onEvent?: ((event: WorkbenchEvent) => void) | undefined;
}

export function createJournalPanel(options: JournalPanelOptions): JournalSession {
  const history = new HistoryTab(
    options.list,
    options.count,
    options.empty,
    options.exportButton,
  );
  const session = createJournalSession({
    journal: openJournal(options.namespace),
    view: {
      refresh: (events) => history.refresh(events),
      refreshLabels: () => history.refreshLabels(),
    },
    datasetId: options.datasetId,
    onEvent: options.onEvent,
  });

  options.exportButton.addEventListener("click", () => {
    void (async () => {
      const markdown = await session.exportMarkdown();
      const blob = new Blob([markdown], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sql-practice-${new Date().toISOString().slice(0, 10)}.md`;
      link.click();
      URL.revokeObjectURL(url);
    })();
  });

  return session;
}
