import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearImportedTables,
  loadImportedTables,
  saveImportedTables,
  type ImportedTable,
  type ImportedTablesRecord,
} from "../src/bench-kit/csv-store";
import { openKv } from "../src/bench-kit/idb-kv";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function namespace(): string {
  return `csv-store-${Math.random().toString(36).slice(2)}`;
}

function record(name: string): ImportedTable {
  return {
    name,
    filename: `${name}.csv`,
    csvText: "id,name\n1,Ada",
    delimiter: ",",
    hasHeader: true,
    rows: 1,
    importedAt: 1,
  };
}

describe("csv-store scoped persistence", () => {
  it("saves one scoped record and returns it only for the matching dataset", async () => {
    const ns = namespace();
    const tables = [record("people"), record("notes")];

    await saveImportedTables("demo", tables, ns);

    expect(await loadImportedTables("demo", ns)).toEqual(tables);
    const kv = await openKv(ns);
    expect(await kv.get<ImportedTablesRecord>("csv-tables")).toEqual({
      datasetId: "demo",
      tables,
    });

    expect(await loadImportedTables("bookshop", ns)).toEqual([]);
    expect(await kv.get("csv-tables")).toBeUndefined();
  });

  it("deletes the stored record when saving an empty table list", async () => {
    const ns = namespace();
    await saveImportedTables("demo", [record("people")], ns);

    await saveImportedTables("demo", [], ns);

    expect(await openKv(ns).then((kv) => kv.get("csv-tables"))).toBeUndefined();
    expect(await loadImportedTables("demo", ns)).toEqual([]);
  });

  it("clears the stored record", async () => {
    const ns = namespace();
    await saveImportedTables("demo", [record("people")], ns);

    await clearImportedTables(ns);

    expect(await openKv(ns).then((kv) => kv.get("csv-tables"))).toBeUndefined();
  });

  it("migrates a legacy bare array by adopting it into the requested dataset", async () => {
    const ns = namespace();
    const legacy = [record("people")];
    const kv = await openKv(ns);
    await kv.put("csv-tables", legacy);

    expect(await loadImportedTables("demo", ns)).toEqual(legacy);
    expect(await kv.get<ImportedTablesRecord>("csv-tables")).toEqual({
      datasetId: "demo",
      tables: legacy,
    });

    expect(await loadImportedTables("other", ns)).toEqual([]);
    expect(await kv.get("csv-tables")).toBeUndefined();
  });

  it("drops an empty legacy array instead of writing an empty scoped record", async () => {
    const ns = namespace();
    const kv = await openKv(ns);
    await kv.put("csv-tables", []);

    expect(await loadImportedTables("demo", ns)).toEqual([]);
    expect(await kv.get("csv-tables")).toBeUndefined();
  });
});
