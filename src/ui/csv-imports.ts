import type { Engine } from "../bench-kit/engine";
import { importNameKey } from "../bench-kit/csv";
import { hasImportNameConflict, restoreCsvImports } from "../bench-kit/csv-restore";
import {
  deleteImportedTable,
  listImportedTables,
  saveImportedTable,
  type ImportedTable,
} from "../bench-kit/csv-store";
import type { CsvWorkerPort } from "../bench-kit/csv-worker";
import { formatCount } from "../bench-kit/format";
import { createImportFlow } from "../bench-kit/import-flow";
import type { WorkbenchEvent } from "../bench-kit/journal";
import { starterQuery } from "../bench-kit/prefill";
import { WorkerRpcError } from "../bench-kit/wasm/worker-rpc";
import type { SessionState } from "../app/session-state";
import { ImportModal, type ImportSelection } from "./import-modal";
import type { SqlEditor } from "./sql-editor";

class ImportEngineFailure {
  constructor(readonly cause: unknown) {}
}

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
  engine: Engine & { readonly dead: boolean };
  csv: CsvWorkerPort;
  namespace?: string | undefined;
  modalElements: ImportModalElements;
  importButton: HTMLButtonElement;
  editor: SqlEditor;
  state: SessionState;
  recordEvent(event: WorkbenchEvent): Promise<void>;
  refreshSchema(title: string): Promise<void>;
  selectView(view: string): void;
  recoverEngine(): Promise<void>;
}

export interface CsvImports {
  find(name: string): ImportedTable | undefined;
  notice(): string;
  replay(): Promise<void>;
  remove(name: string): Promise<void>;
  isModalOpen(): boolean;
  dispose(): void;
}

export function createCsvImports(options: CsvImportsOptions): CsvImports {
  const { host, engine, csv, namespace, editor, state } = options;
  const MAX_CSV_BYTES = 50 * 1024 * 1024;
  const MAX_CSV_MB = MAX_CSV_BYTES / (1024 * 1024);

  let liveImports = new Map<string, ImportedTable>();
  let importRestoreNotice = "";

  function findLiveImport(name: string): ImportedTable | undefined {
    const key = importNameKey(name);
    for (const table of liveImports.values()) {
      if (importNameKey(table.name) === key) return table;
    }
    return undefined;
  }

  const importModal = new ImportModal(options.modalElements, csv);

  async function executeImport(
    filename: string,
    selection: ImportSelection,
    queuedAfter = 0,
  ): Promise<void> {
    const keepOnSchema = queuedAfter > 0;
    const existing = findLiveImport(selection.tableName);
    const replace = existing !== undefined;
    if (!replace && await hasImportNameConflict(engine, selection.tableName)) {
      throw new Error(`"${selection.tableName}" is already in use — pick another table name.`);
    }

    const script = await csv.buildScript(
      selection.tableName,
      selection.csvText,
      { delimiter: selection.delimiter, hasHeader: selection.hasHeader },
      replace,
    );
    let outcome;
    try {
      outcome = await engine.run(script);
    } catch (err) {
      console.error("[sql-workbench] import hit an engine failure", err);
      throw new ImportEngineFailure(err);
    }
    if (outcome.kind === "error") throw new Error(outcome.message);

    const record: ImportedTable = {
      name: selection.tableName,
      filename,
      csvText: selection.csvText,
      delimiter: selection.delimiter,
      hasHeader: selection.hasHeader,
      rows: selection.rows,
      importedAt: Date.now(),
    };
    await saveImportedTable(record, namespace);
    if (existing) liveImports.delete(existing.name);
    liveImports.set(record.name, record);
    await options.recordEvent({
      id: crypto.randomUUID(),
      type: "csv-import",
      ts: Date.now(),
      name: selection.tableName,
      rows: selection.rows,
    });
    await options.refreshSchema(state.dataset.current.title);

    if (!editor.value.trim()) {
      editor.setValue(starterQuery(selection.tableName), { clearCaret: true });
    }
    state.setStatus(
      `Imported ${formatCount(selection.rows)} rows into ${selection.tableName}` +
        (keepOnSchema ? ` — ${queuedAfter} more file${queuedAfter === 1 ? "" : "s"} queued` : ""),
    );
    options.selectView(keepOnSchema ? "schema" : "results");
  }

  const importFlow = createImportFlow<ImportSelection>({
    modal: importModal,
    maxCsvBytes: MAX_CSV_BYTES,
    maxCsvMb: MAX_CSV_MB,
    status: (message) => state.setStatus(message),
    execute: async (file, selection, queuedAfter) => {
      try {
        return await state.serializeDataChange(() =>
          executeImport(file.name, selection, queuedAfter),
        );
      } catch (err) {
        if (!(err instanceof ImportEngineFailure)) throw err;
        if (engine.dead || err.cause instanceof WorkerRpcError) await options.recoverEngine();
        throw new Error(
          "The database engine crashed during the import — it has been restarted; try the import again.",
        );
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

  async function replay(): Promise<void> {
    liveImports.clear();
    importRestoreNotice = "";
    const { restored, conflicts, failures } = await restoreCsvImports(
      engine,
      await listImportedTables(namespace),
      csv,
    );
    liveImports = restored;
    const notices: string[] = [];
    if (conflicts.length > 0) {
      notices.push(`Skipped saved CSVs with names in use: ${conflicts.join(", ")} (still saved)`);
    }
    if (failures.length > 0) {
      for (const { name, message } of failures) {
        console.error(`[sql-workbench] could not restore imported table "${name}": ${message}`);
      }
      notices.push(`Could not restore: ${failures.map(({ name }) => name).join(", ")} — see console`);
    }
    importRestoreNotice = notices.join(". ");
  }

  async function removeImportedTable(name: string): Promise<void> {
    const existing = findLiveImport(name);
    if (!existing) return;
    const outcome = await engine.run(`DROP TABLE IF EXISTS "${existing.name}";`);
    if (outcome.kind === "error") {
      console.error("[sql-workbench] drop failed", outcome.message);
      state.setStatus(`Could not remove ${existing.name} — see console`);
      return;
    }
    await deleteImportedTable(existing.name, namespace);
    liveImports.delete(existing.name);
    await options.refreshSchema(state.dataset.current.title);
    await options.recordEvent({
      id: crypto.randomUUID(),
      type: "csv-import-removed",
      ts: Date.now(),
      name,
    });
    state.setStatus(`Removed ${name}`);
  }

  return {
    find: findLiveImport,
    notice: () => importRestoreNotice,
    replay,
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
