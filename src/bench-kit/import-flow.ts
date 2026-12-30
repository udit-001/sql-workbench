export interface ImportFile {
  name: string;
  size: number;
  text(): Promise<string>;
}

export interface ImportModalPort<Selection> {
  onClosed(callback: () => void): void;
  onCancelAll(callback: () => void): void;
  onExecute(callback: (selection: Selection) => Promise<void>): void;
  openFor(filename: string, csvText: string): Promise<void>;
  setQueued(count: number): void;
}

export interface ImportFlowOptions<Selection> {
  modal: ImportModalPort<Selection>;
  maxCsvBytes: number;
  maxCsvMb: number;
  status(message: string): void;
  execute(file: ImportFile, selection: Selection, queuedAfter: number): Promise<void>;
}

export interface ImportFlow {
  add(files: ImportFile[]): void;
  /** Drop every queued file; the file in progress still finishes. */
  cancelAll(): void;
}

export function createImportFlow<Selection>(options: ImportFlowOptions<Selection>): ImportFlow {
  let queue: ImportFile[] = [];
  let active = false;

  function syncQueued(): void {
    options.modal.setQueued(queue.length);
  }

  function cancelAll(): void {
    queue = [];
    syncQueued();
  }

  async function next(): Promise<void> {
    const file = queue.shift();
    syncQueued();
    if (!file) {
      active = false;
      return;
    }
    active = true;
    try {
      if (file.size > options.maxCsvBytes) {
        options.status(`Skipped ${file.name} — the bench caps imports at ${options.maxCsvMb} MB`);
        void next();
        return;
      }
      options.modal.onExecute((selection) => options.execute(file, selection, queue.length));
      await options.modal.openFor(file.name, await file.text());
    } catch (err) {
      console.error("[sql-workbench] could not read CSV file", err);
      options.status(`Could not read ${file.name} — see console`);
      void next();
    }
  }

  options.modal.onClosed(() => void next());
  options.modal.onCancelAll(cancelAll);

  return {
    add(files: ImportFile[]): void {
      queue.push(...files);
      syncQueued();
      if (!active) void next();
    },
    cancelAll,
  };
}
