import {
  CsvImportEngineFailure,
  CsvTableNameConflictError,
  type CsvImportSelection,
  type CsvTables,
} from "../bench-kit/csv-tables";
import type { ImportedTable } from "../bench-kit/csv-store";
import type { CsvAnalyzer } from "../bench-kit/csv-worker";
import { formatCount } from "../bench-kit/format";
import { createImportFlow } from "../bench-kit/import-flow";
import { starterQuery } from "../bench-kit/prefill";
import type { SessionState } from "../app/session-state";
import { ImportModal, ImportRecoveryError } from "./import-modal";
import type { SqlEditor } from "./sql-editor";

export interface ImportModalElements {
  overlay: HTMLElement;
  fileMeta: HTMLElement;
  preview: HTMLElement;
  nameInput: HTMLInputElement;
  delimiterSelect: HTMLSelectElement;
  headerCheckbox: HTMLInputElement;
  importButton: HTMLButtonElement;
  cancelButton: HTMLButtonElement;
  cancelAllButton: HTMLButtonElement;
  errorBox: HTMLElement;
}

export interface CsvImportsOptions {
  host: HTMLElement;
  analyzer: CsvAnalyzer;
  modalElements: ImportModalElements;
  importButton: HTMLButtonElement;
  editor: SqlEditor;
  state: SessionState;
  tables: CsvTables;
  selectView(view: string): void;
  recoverEngine(): Promise<void>;
  hasSampleDataset(): boolean;
  clearDataset(): Promise<boolean>;
  clearResults(): void;
}

export interface CsvImports {
  find(name: string): ImportedTable | undefined;
  notice(): string;
  restore(): Promise<void>;
  discard(): Promise<void>;
  names(): string[];
  remove(name: string): Promise<void>;
  isModalOpen(): boolean;
  dispose(): void;
}

export function createCsvImports(options: CsvImportsOptions): CsvImports {
  const { host, editor, state, tables } = options;
  const MAX_CSV_BYTES = 50 * 1024 * 1024;
  const MAX_CSV_MB = MAX_CSV_BYTES / (1024 * 1024);

  const importModal = new ImportModal(options.modalElements, options.analyzer);

  const importFlow = createImportFlow<CsvImportSelection>({
    modal: importModal,
    maxCsvBytes: MAX_CSV_BYTES,
    maxCsvMb: MAX_CSV_MB,
    status: (message) => state.setStatus(message),
    execute: async (file, selection, queuedAfter) => {
      const keepOnSchema = queuedAfter > 0;
      try {
        return await state.serializeDataChange(async () => {
          const record = await tables.importTable(file.name, selection);
          if (!editor.value.trim()) {
            editor.setValue(starterQuery(record.name), { clearCaret: true });
          }
          state.setStatus(
            `Imported ${formatCount(record.rows)} rows into ${record.name}` +
              (keepOnSchema
                ? ` — ${queuedAfter} more file${queuedAfter === 1 ? "" : "s"} queued`
                : ""),
          );
          options.selectView(keepOnSchema ? "schema" : "results");
        });
      } catch (err) {
        if (err instanceof CsvImportEngineFailure) {
          if (err.recoverable) await options.recoverEngine();
          throw new Error(
            "The database engine crashed during the import — it has been restarted; try the import again.",
          );
        }
        if (err instanceof CsvTableNameConflictError) {
          const conflict =
            `"${err.tableName}" is already in use — the current database already has a table with that name. ` +
            "Pick a different table name, or ";
          if (options.hasSampleDataset()) {
            throw new ImportRecoveryError(
              `${conflict}use no sample data.`,
              "Use no sample data",
              () => options.clearDataset(),
            );
          }
          throw new Error(`${conflict}drop the existing table first (DROP TABLE "${err.tableName}";).`);
        }
        throw err;
      }
    },
  });

  options.importButton.addEventListener("click", () => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".csv,text/csv,text/plain";
    picker.multiple = true;
    picker.addEventListener("change", () => {
      const files = [...(picker.files ?? [])];
      if (files.length > 0) importFlow.add(files);
    });
    picker.click();
  });

  let dragDepth = 0;
  function dragEnter(event: DragEvent): void {
    event.preventDefault();
    dragDepth++;
    host.classList.add("dragging");
  }
  function dragLeave(): void {
    if (--dragDepth <= 0) {
      dragDepth = 0;
      host.classList.remove("dragging");
    }
  }
  function dragOver(event: DragEvent): void {
    event.preventDefault();
  }
  function drop(event: DragEvent): void {
    event.preventDefault();
    dragDepth = 0;
    host.classList.remove("dragging");
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length > 0) importFlow.add(files);
  }
  host.addEventListener("dragenter", dragEnter);
  host.addEventListener("dragleave", dragLeave);
  host.addEventListener("dragover", dragOver);
  host.addEventListener("drop", drop);

  async function removeImportedTable(name: string): Promise<void> {
    const result = await tables.remove(name);
    if (result.status === "failed") {
      console.error("[sql-workbench] drop failed", result.message);
      state.setStatus(`Could not remove ${result.tableName} — see console`);
      return;
    }
    if (result.status === "removed") {
      options.clearResults();
      state.setStatus(`Removed ${name}`);
    }
  }

  return {
    find: (name) => tables.find(name),
    notice: () => tables.notice(),
    restore: () => tables.restore(),
    discard: () => tables.discard(),
    names: () => tables.names(),
    remove: (name) => state.serializeDataChange(() => removeImportedTable(name)),
    isModalOpen: () => importModal.isOpen(),
    dispose() {
      importModal.dispose();
      host.removeEventListener("dragenter", dragEnter);
      host.removeEventListener("dragleave", dragLeave);
      host.removeEventListener("dragover", dragOver);
      host.removeEventListener("drop", drop);
    },
  };
}
