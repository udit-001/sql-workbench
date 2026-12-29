export interface ImportFile {
  name: string;
  size: number;
  text(): Promise<string>;
}

export interface ImportModalPort<Selection> {
  isOpen(): boolean;
  onExecute(
    callback: (selection: Selection) => Promise<void>,
    onImported?: () => void,
  ): void;
  openFor(filename: string, csvText: string): Promise<void>;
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
}

export function createImportFlow<Selection>(options: ImportFlowOptions<Selection>): ImportFlow {
  let queue: ImportFile[] = [];

  async function next(): Promise<void> {
    const file = queue.shift();
    if (!file) return;
    try {
      if (file.size > options.maxCsvBytes) {
        options.status(`Skipped ${file.name} — the bench caps imports at ${options.maxCsvMb} MB`);
        void next();
        return;
      }
      options.modal.onExecute(
        (selection) => options.execute(file, selection, queue.length),
        () => void next(),
      );
      await options.modal.openFor(file.name, await file.text());
    } catch (err) {
      console.error("[sql-workbench] could not read CSV file", err);
      options.status(`Could not read ${file.name} — see console`);
    }
  }

  return {
    add(files: ImportFile[]): void {
      if (files.length === 0) return;
      if (options.modal.isOpen()) {
        queue.push(...files);
        return;
      }
      queue = files;
      void next();
    },
  };
}
