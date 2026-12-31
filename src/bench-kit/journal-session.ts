import { eventsToMarkdown } from "./export-markdown";
import { createAttemptRecorder, type AttemptRecorder } from "./journal-attempt";
import type { Journal, WorkbenchEvent } from "./journal";

export interface JournalHistoryView {
  refresh(events: WorkbenchEvent[]): Promise<void>;
  refreshLabels(): void;
}

export interface JournalSessionOptions {
  journal: Journal | Promise<Journal>;
  view: JournalHistoryView;
  datasetId(): string;
  onEvent?: ((event: WorkbenchEvent) => void) | undefined;
}

export interface JournalSession {
  readonly attempts: AttemptRecorder;
  recordEvent(event: WorkbenchEvent): Promise<void>;
  refresh(): Promise<void>;
  refreshLabels(): void;
  exportMarkdown(): Promise<string>;
  events(): Promise<WorkbenchEvent[]>;
}

export function createJournalSession(options: JournalSessionOptions): JournalSession {
  const journalPromise = Promise.resolve(options.journal);

  async function recordEvent(event: WorkbenchEvent): Promise<void> {
    const journal = await journalPromise;
    await journal.append(event);
    await options.view.refresh(await journal.list());
    options.onEvent?.(event);
  }

  const attempts = createAttemptRecorder({
    write: recordEvent,
    recent: async () => (await journalPromise).list(),
    id: () => crypto.randomUUID(),
    now: () => Date.now(),
    fixture: () => options.datasetId(),
  });

  async function exportMarkdown(): Promise<string> {
    const journal = await journalPromise;
    return eventsToMarkdown(await journal.list());
  }

  return {
    attempts,
    recordEvent,
    async refresh(): Promise<void> {
      const journal = await journalPromise;
      await options.view.refresh(await journal.list());
    },
    refreshLabels: () => options.view.refreshLabels(),
    exportMarkdown,
    async events(): Promise<WorkbenchEvent[]> {
      const journal = await journalPromise;
      return journal.list();
    },
  };
}
