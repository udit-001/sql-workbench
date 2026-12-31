import { importNameKey } from "./csv";
import { hasImportNameConflict, restoreCsvImports } from "./csv-restore";
import {
  clearImportedTables,
  loadImportedTables,
  saveImportedTables,
  type ImportedTable,
} from "./csv-store";
import type { CsvWorkerPort } from "./csv-worker";
import type { Engine } from "./engine";
import type { WorkbenchEvent } from "./journal";
import { WorkerRpcError } from "./wasm/worker-rpc";

export interface CsvImportSelection {
  tableName: string;
  csvText: string;
  delimiter: string;
  hasHeader: boolean;
  rows: number;
}

export class CsvImportEngineFailure {
  constructor(
    readonly cause: unknown,
    readonly recoverable: boolean,
  ) {}
}

export class CsvTableNameConflictError extends Error {
  constructor(readonly tableName: string) {
    super(`"${tableName}" is already in use — pick another table name.`);
    this.name = "CsvTableNameConflictError";
  }
}

export type RemoveCsvResult =
  | { status: "removed" }
  | { status: "missing" }
  | { status: "failed"; tableName: string; message: string };

export interface CsvTablesOptions {
  engine: Engine & { readonly dead?: boolean };
  csv: Pick<CsvWorkerPort, "buildScript">;
  datasetId(): string;
  namespace?: string | undefined;
  recordEvent(event: WorkbenchEvent): Promise<void>;
  refreshSchema(): Promise<void>;
}

export interface CsvTables {
  find(name: string): ImportedTable | undefined;
  names(): string[];
  notice(): string;
  restore(): Promise<void>;
  discard(): Promise<void>;
  importTable(filename: string, selection: CsvImportSelection): Promise<ImportedTable>;
  remove(name: string): Promise<RemoveCsvResult>;
}

export function createCsvTables(options: CsvTablesOptions): CsvTables {
  const { engine, csv, namespace } = options;

  let liveImports = new Map<string, ImportedTable>();
  let importRestoreNotice = "";

  function findLiveImport(name: string): ImportedTable | undefined {
    const key = importNameKey(name);
    for (const table of liveImports.values()) {
      if (importNameKey(table.name) === key) return table;
    }
    return undefined;
  }

  function names(): string[] {
    return [...liveImports.values()].map((table) => table.name);
  }

  async function importTable(
    filename: string,
    selection: CsvImportSelection,
  ): Promise<ImportedTable> {
    const existing = findLiveImport(selection.tableName);
    const replace = existing !== undefined;
    if (!replace && (await hasImportNameConflict(engine, selection.tableName))) {
      throw new CsvTableNameConflictError(selection.tableName);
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
      throw new CsvImportEngineFailure(
        err,
        engine.dead === true || err instanceof WorkerRpcError,
      );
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
    const next = new Map(liveImports);
    if (existing) next.delete(existing.name);
    next.set(record.name, record);
    await saveImportedTables(options.datasetId(), [...next.values()], namespace);
    liveImports = next;
    await options.recordEvent({
      id: crypto.randomUUID(),
      type: "csv-import",
      ts: Date.now(),
      name: selection.tableName,
      rows: selection.rows,
    });
    await options.refreshSchema();
    return record;
  }

  async function restore(): Promise<void> {
    liveImports = new Map();
    importRestoreNotice = "";
    try {
      const saved = await loadImportedTables(options.datasetId(), namespace);
      const { restored, conflicts, failures } = await restoreCsvImports(engine, saved, csv);
      liveImports = restored;
      for (const name of conflicts) {
        console.warn(
          `[sql-workbench] could not restore imported table "${name}": name already in use`,
        );
      }
      for (const { name, message } of failures) {
        console.error(`[sql-workbench] could not restore imported table "${name}": ${message}`);
      }
      if (failures.length > 0) {
        importRestoreNotice =
          `Could not restore: ${failures.map(({ name }) => name).join(", ")} — see console`;
      }
    } catch (err) {
      console.error("[sql-workbench] could not restore imported tables", err);
    }
  }

  async function discard(): Promise<void> {
    liveImports = new Map();
    importRestoreNotice = "";
    try {
      await clearImportedTables(namespace);
    } catch (err) {
      console.error("[sql-workbench] could not clear imported tables", err);
    }
  }

  async function remove(name: string): Promise<RemoveCsvResult> {
    const existing = findLiveImport(name);
    if (!existing) return { status: "missing" };
    const outcome = await engine.run(`DROP TABLE IF EXISTS "${existing.name}";`);
    if (outcome.kind === "error") {
      return { status: "failed", tableName: existing.name, message: outcome.message };
    }
    const next = new Map(liveImports);
    next.delete(existing.name);
    await saveImportedTables(options.datasetId(), [...next.values()], namespace);
    liveImports = next;
    await options.refreshSchema();
    await options.recordEvent({
      id: crypto.randomUUID(),
      type: "csv-import-removed",
      ts: Date.now(),
      name,
    });
    return { status: "removed" };
  }

  return {
    find: findLiveImport,
    names,
    notice: () => importRestoreNotice,
    restore,
    discard,
    importTable,
    remove,
  };
}
