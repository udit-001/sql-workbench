import { openKv } from "./idb-kv";

const KEY = "csv-tables";

export interface ImportedTable {
  /** Sanitized SQL table name (unique key for this list). */
  name: string;
  /** Original filename, shown in the schema panel tooltip. */
  filename: string;
  csvText: string;
  delimiter: string;
  hasHeader: boolean;
  rows: number;
  importedAt: number;
}

export interface ImportedTablesRecord {
  datasetId: string;
  tables: ImportedTable[];
}

export async function loadImportedTables(
  datasetId: string,
  namespace?: string,
): Promise<ImportedTable[]> {
  const kv = await openKv(namespace);
  const stored = await kv.get<ImportedTablesRecord | ImportedTable[]>(KEY);
  if (stored === undefined) return [];
  if (Array.isArray(stored)) {
    if (stored.length === 0) {
      await kv.delete(KEY);
      return [];
    }
    const record: ImportedTablesRecord = { datasetId, tables: stored.slice() };
    await kv.put(KEY, record);
    return record.tables.slice();
  }
  if (stored.datasetId !== datasetId) {
    await kv.delete(KEY);
    return [];
  }
  if (!Array.isArray(stored.tables)) {
    await kv.delete(KEY);
    return [];
  }
  return stored.tables.slice();
}

export async function saveImportedTables(
  datasetId: string,
  tables: ImportedTable[],
  namespace?: string,
): Promise<void> {
  const kv = await openKv(namespace);
  if (tables.length === 0) {
    await kv.delete(KEY);
    return;
  }
  const record: ImportedTablesRecord = { datasetId, tables: tables.slice() };
  await kv.put(KEY, record);
}

export async function clearImportedTables(namespace?: string): Promise<void> {
  const kv = await openKv(namespace);
  await kv.delete(KEY);
}
