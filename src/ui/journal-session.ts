import { eventsToMarkdown } from "../bench-kit/export-markdown";
import { openJournal } from "../bench-kit/journal-idb";
import { createAttemptRecorder } from "../bench-kit/journal-attempt";
import type { WorkbenchEvent } from "../bench-kit/journal";
import { HistoryTab } from "./history-tab";

export interface JournalSessionOptions {
  namespace?: string | undefined;
  list: HTMLElement;
  count: HTMLElement;
  empty: HTMLElement;
  exportButton: HTMLButtonElement;
  datasetId(): string;
  onEvent?: ((event: WorkbenchEvent) => void) | undefined;
}

export interface JournalSession {
  readonly attempts: ReturnType<typeof createAttemptRecorder>;
  recordEvent(event: WorkbenchEvent): Promise<void>;
  refresh(): Promise<void>;
  refreshLabels(): void;
  exportMarkdown(): Promise<string>;
  events(): Promise<WorkbenchEvent[]>;
}

export function createJournalSession(options: JournalSessionOptions): JournalSession {
  const journalPromise = openJournal(options.namespace);
  const history = new HistoryTab(
    options.list,
    options.count,
    options.empty,
    options.exportButton,
  );

  async function recordEvent(event: WorkbenchEvent): Promise<void> {
    const journal = await journalPromise;
    await journal.append(event);
    await history.refresh(await journal.list());
    options.onEvent?.(event);
  }

  const attempts = createAttemptRecorder({
    write: recordEvent,
    id: () => crypto.randomUUID(),
    now: () => Date.now(),
    fixture: () => options.datasetId(),
  });

  async function exportMarkdown(): Promise<string> {
    const journal = await journalPromise;
    return eventsToMarkdown(await journal.list());
  }

  options.exportButton.addEventListener("click", () => {
    void (async () => {
      const markdown = await exportMarkdown();
      const blob = new Blob([markdown], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sql-practice-${new Date().toISOString().slice(0, 10)}.md`;
      link.click();
      URL.revokeObjectURL(url);
    })();
  });

  return {
    attempts,
    recordEvent,
    async refresh(): Promise<void> {
      const journal = await journalPromise;
      await history.refresh(await journal.list());
    },
    refreshLabels: () => history.refreshLabels(),
    exportMarkdown,
    async events(): Promise<WorkbenchEvent[]> {
      const journal = await journalPromise;
      return journal.list();
    },
  };
}
