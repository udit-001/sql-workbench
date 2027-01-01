import { afterEach, describe, expect, it, vi } from "vitest";
import { createSessionState } from "../src/app/session-state";
import {
  CsvImportEngineFailure,
  CsvTableNameConflictError,
  type CsvTables,
} from "../src/bench-kit/csv-tables";
import type { ImportedTable } from "../src/bench-kit/csv-store";
import { starterQuery } from "../src/bench-kit/prefill";
import { createCsvImports } from "../src/ui/csv-imports";
import {
  FakeDocument,
  FakeElement,
  flush,
  parseAnalyzer,
  restoreGlobals,
} from "./import-dom";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  restoreGlobals();
});

function tableRecord(name = "people"): ImportedTable {
  return {
    name,
    filename: `${name}.csv`,
    csvText: "id,name\n1,Ada",
    delimiter: ",",
    hasHeader: true,
    rows: 1,
    importedAt: 0,
  };
}

function fakeFile(name: string) {
  return {
    name,
    size: 18,
    async text() {
      return "id,name\n1,Ada";
    },
  };
}

async function until(predicate: () => boolean, timeoutMs = 500): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not reached");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function setup() {
  const document = new FakeDocument();
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", {
    setTimeout: vi.fn(() => 1),
    clearTimeout: vi.fn(),
  });

  const element = () => document.createElement();
  const modalElements = {
    overlay: element(),
    fileMeta: element(),
    preview: element(),
    nameInput: element(),
    delimiterSelect: element(),
    headerCheckbox: element(),
    importButton: element(),
    cancelButton: element(),
    cancelAllButton: element(),
    errorBox: element(),
  };
  const host = element();
  const importButton = element();
  const statuses: string[] = [];
  const state = createSessionState({
    setStatus: (message) => statuses.push(message),
    notice: () => "",
  });
  const editor = {
    value: "",
    baseline: "",
    modified: false,
    setValue: vi.fn(),
    clear: vi.fn(),
    replaceText: vi.fn(),
    restoreDraft: vi.fn(),
    refreshHighlight: vi.fn(),
    insertIdentifier: vi.fn(),
    onChange: vi.fn(() => vi.fn()),
  };
  const record = tableRecord();
  const tables: CsvTables = {
    find: vi.fn((name: string) => (name.toLowerCase() === "people" ? record : undefined)),
    names: vi.fn(() => ["people"]),
    notice: vi.fn(() => "restore note"),
    restore: vi.fn(async () => {}),
    discard: vi.fn(async () => {}),
    importTable: vi.fn(async () => record),
    remove: vi.fn(async () => ({ status: "removed" as const })),
  };
  const selectView = vi.fn();
  const clearResults = vi.fn();
  const recoverEngine = vi.fn(async () => {});
  let sampleDataset = true;
  const clearDataset = vi.fn(async () => {
    sampleDataset = false;
    return true;
  });
  const imports = createCsvImports({
    host: host as unknown as HTMLElement,
    analyzer: parseAnalyzer(),
    modalElements: modalElements as unknown as Parameters<typeof createCsvImports>[0]["modalElements"],
    importButton: importButton as unknown as HTMLButtonElement,
    editor,
    state,
    tables,
    selectView,
    recoverEngine,
    hasSampleDataset: () => sampleDataset,
    clearDataset,
    clearResults,
  });
  return {
    imports,
    host,
    modalElements,
    tables,
    editor,
    statuses,
    selectView,
    recoverEngine,
    clearDataset,
    clearResults,
    setSampleDataset: (value: boolean) => {
      sampleDataset = value;
    },
  };
}

describe("csv imports adapter", () => {
  it("delegates lookup, restore, discard, names, and notice to the table store", async () => {
    const ctx = setup();
    expect(ctx.imports.find("people")).toEqual(tableRecord());
    expect(ctx.imports.notice()).toBe("restore note");
    expect(ctx.imports.names()).toEqual(["people"]);
    expect(ctx.tables.names).toHaveBeenCalledOnce();
    await ctx.imports.restore();
    expect(ctx.tables.restore).toHaveBeenCalledOnce();
    await ctx.imports.discard();
    expect(ctx.tables.discard).toHaveBeenCalledOnce();
  });

  it("reports removal outcomes and logs failed drops", async () => {
    const ctx = setup();
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await ctx.imports.remove("people");
    expect(ctx.statuses.at(-1)).toBe("Removed people");
    expect(ctx.clearResults).toHaveBeenCalledOnce();

    ctx.tables.remove = vi.fn(async () => ({
      status: "failed" as const,
      tableName: "People",
      message: "database is locked",
    }));
    await ctx.imports.remove("people");
    expect(errorLog).toHaveBeenCalledWith("[sql-workbench] drop failed", "database is locked");
    expect(ctx.statuses.at(-1)).toBe("Could not remove People — see console");
    expect(ctx.clearResults).toHaveBeenCalledOnce();

    const count = ctx.statuses.length;
    ctx.tables.remove = vi.fn(async () => ({ status: "missing" as const }));
    await ctx.imports.remove("people");
    expect(ctx.statuses).toHaveLength(count);
    expect(ctx.clearResults).toHaveBeenCalledOnce();
  });

  it("imports a dropped CSV, prefills the editor, updates status, and switches view", async () => {
    const ctx = setup();

    ctx.host.dispatch("drop", {
      preventDefault() {},
      dataTransfer: { files: [fakeFile("people.csv")] },
    });
    await flush();
    await until(() => !ctx.modalElements.importButton.disabled);
    expect(ctx.modalElements.nameInput.value).toBe("people");

    ctx.modalElements.importButton.dispatch("click");
    await until(() => ctx.selectView.mock.calls.length > 0);

    expect(ctx.tables.importTable).toHaveBeenCalledWith("people.csv", {
      tableName: "people",
      csvText: "id,name\n1,Ada",
      delimiter: ",",
      hasHeader: true,
      rows: 1,
    });
    expect(ctx.editor.setValue).toHaveBeenCalledWith(starterQuery("people"), { clearCaret: true });
    expect(ctx.statuses).toContain("Imported 1 rows into people");
    expect(ctx.selectView).toHaveBeenCalledWith("results");

    ctx.imports.dispose();
    expect(ctx.host.listeners.get("drop")).toEqual([]);
  });

  it("offers to switch to no sample data when an import name collides", async () => {
    const ctx = setup();
    ctx.tables.importTable = vi.fn(async () => {
      throw new CsvTableNameConflictError("people");
    });

    ctx.host.dispatch("drop", {
      preventDefault() {},
      dataTransfer: { files: [fakeFile("people.csv")] },
    });
    await flush();
    await until(() => !ctx.modalElements.importButton.disabled);
    ctx.modalElements.importButton.dispatch("click");
    await until(() => !ctx.modalElements.errorBox.hidden);

    const [text, action] = ctx.modalElements.errorBox.children as FakeElement[];
    expect(text?.textContent).toContain("already has a table with that name");
    expect(action?.textContent).toBe("Use no sample data");

    action?.dispatch("click");
    await flush();

    expect(ctx.clearDataset).toHaveBeenCalledOnce();
    expect(ctx.modalElements.errorBox.hidden).toBe(true);
  });

  it("explains how to recover from a conflict with no sample dataset loaded", async () => {
    const ctx = setup();
    ctx.setSampleDataset(false);
    ctx.tables.importTable = vi.fn(async () => {
      throw new CsvTableNameConflictError("people");
    });

    ctx.host.dispatch("drop", {
      preventDefault() {},
      dataTransfer: { files: [fakeFile("people.csv")] },
    });
    await flush();
    await until(() => !ctx.modalElements.importButton.disabled);
    ctx.modalElements.importButton.dispatch("click");
    await until(() => !ctx.modalElements.errorBox.hidden);

    expect(ctx.modalElements.errorBox.textContent).toContain("drop the existing table first");
    expect(ctx.modalElements.errorBox.textContent).toContain('DROP TABLE "people";');
    expect(ctx.clearDataset).not.toHaveBeenCalled();
  });

  it("recovers the engine and reports a friendly message when the import crashes", async () => {
    const ctx = setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.tables.importTable = vi.fn(async () => {
      throw new CsvImportEngineFailure(new Error("worker died"), true);
    });

    ctx.host.dispatch("drop", {
      preventDefault() {},
      dataTransfer: { files: [fakeFile("people.csv")] },
    });
    await flush();
    await until(() => !ctx.modalElements.importButton.disabled);
    ctx.modalElements.importButton.dispatch("click");
    await until(() => ctx.recoverEngine.mock.calls.length > 0);
    await flush();

    expect(ctx.recoverEngine).toHaveBeenCalledOnce();
    expect(ctx.modalElements.errorBox.textContent).toBe(
      "The database engine crashed during the import — it has been restarted; try the import again.",
    );
    expect(ctx.modalElements.errorBox.hidden).toBe(false);
    expect(ctx.selectView).not.toHaveBeenCalled();
  });
});
