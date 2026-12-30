import { afterEach, describe, expect, it, vi } from "vitest";
import type { CsvAnalysis } from "../src/bench-kit/csv";
import type { CsvAnalyzer } from "../src/bench-kit/csv-worker";
import { createImportFlow, type ImportFile } from "../src/bench-kit/import-flow";
import type { ImportSelection } from "../src/ui/import-modal";
import { deferred, flush, restoreGlobals, setupImportModal } from "./import-dom";

afterEach(restoreGlobals);

const CSV = "id,name\n1,Ada\n2,Lin";

function csvFile(name: string): File {
  return new File([CSV], name);
}

function setupFlow(execute: (file: ImportFile) => Promise<void>, analyzer?: CsvAnalyzer) {
  const { elements, modal, flushTimers } = setupImportModal(analyzer);
  const flow = createImportFlow<ImportSelection>({
    modal,
    maxCsvBytes: 1024,
    maxCsvMb: 1,
    status: () => {},
    execute,
  });
  return { elements, modal, flushTimers, flow };
}

describe("import flow", () => {
  it("gives a drop during an in-flight import its own modal afterwards", async () => {
    const gate = deferred();
    const started: string[] = [];
    let active = false;
    const { elements, modal, flow } = setupFlow((file) => {
      started.push(file.name);
      if (!active) {
        active = true;
        return gate.promise;
      }
      return Promise.resolve();
    });

    flow.add([csvFile("first.csv")]);
    await flush();
    expect(elements.nameInput.value).toBe("first");

    elements.importButton.dispatch("click");
    expect(started).toEqual(["first.csv"]);

    flow.add([csvFile("second.csv")]);
    await flush();
    expect(elements.nameInput.value).toBe("first");

    gate.resolve();
    await flush();

    expect(elements.overlay.classList.contains("closing")).toBe(false);
    expect(modal.isOpen()).toBe(true);
    expect(elements.nameInput.value).toBe("second");
    expect(elements.importButton.disabled).toBe(false);

    elements.importButton.dispatch("click");
    await flush();
    expect(started).toEqual(["first.csv", "second.csv"]);
  });

  it("opens a file dropped before canceling the current preview", async () => {
    const started: string[] = [];
    const { elements, modal, flushTimers, flow } = setupFlow((file) => {
      started.push(file.name);
      return Promise.resolve();
    });

    flow.add([csvFile("first.csv")]);
    await flush();
    flow.add([csvFile("second.csv")]);
    await flush();
    expect(elements.nameInput.value).toBe("first");

    elements.cancelButton.dispatch("click");
    await flush();

    expect(elements.overlay.classList.contains("closing")).toBe(false);
    expect(modal.isOpen()).toBe(true);
    expect(elements.nameInput.value).toBe("second");
    flushTimers();
    expect(modal.isOpen()).toBe(true);

    elements.importButton.dispatch("click");
    await flush();
    expect(started).toEqual(["second.csv"]);
  });

  it("drops every queued file on Cancel all while the in-flight file finishes", async () => {
    const gate = deferred();
    const started: string[] = [];
    let active = false;
    const { elements, modal, flushTimers, flow } = setupFlow((file) => {
      started.push(file.name);
      if (!active) {
        active = true;
        return gate.promise;
      }
      return Promise.resolve();
    });

    flow.add([csvFile("first.csv"), csvFile("second.csv"), csvFile("third.csv")]);
    await flush();
    expect(elements.nameInput.value).toBe("first");
    expect(elements.cancelAllButton.hidden).toBe(false);

    elements.importButton.dispatch("click");
    expect(started).toEqual(["first.csv"]);

    elements.cancelAllButton.dispatch("click");
    expect(elements.cancelAllButton.hidden).toBe(true);

    gate.resolve();
    await flush();
    flushTimers();
    expect(started).toEqual(["first.csv"]);
    expect(modal.isOpen()).toBe(false);
  });

  it("opens a file dropped during the closing animation", async () => {
    const started: string[] = [];
    const { elements, modal, flushTimers, flow } = setupFlow((file) => {
      started.push(file.name);
      return Promise.resolve();
    });

    flow.add([csvFile("first.csv")]);
    await flush();
    elements.cancelButton.dispatch("click");
    expect(elements.overlay.classList.contains("closing")).toBe(true);

    flow.add([csvFile("second.csv")]);
    await flush();

    expect(elements.overlay.classList.contains("closing")).toBe(false);
    expect(modal.isOpen()).toBe(true);
    expect(elements.nameInput.value).toBe("second");
    flushTimers();
    expect(modal.isOpen()).toBe(true);

    elements.importButton.dispatch("click");
    await flush();
    expect(started).toEqual(["second.csv"]);
  });

  it("drops queued files on Cancel all while the current file is still parsing", async () => {
    const gate = deferred<CsvAnalysis>();
    const analyzer: CsvAnalyzer = { analyze: () => gate.promise, cancel: vi.fn() };
    const { elements, modal, flow } = setupFlow(() => Promise.resolve(), analyzer);

    flow.add([csvFile("first.csv"), csvFile("second.csv")]);
    await flush();
    expect(modal.isOpen()).toBe(true);
    expect(elements.importButton.disabled).toBe(true);
    expect(elements.cancelAllButton.hidden).toBe(false);

    elements.cancelAllButton.dispatch("click");
    expect(elements.cancelAllButton.hidden).toBe(true);
    expect(modal.isOpen()).toBe(true);

    gate.resolve({ columns: ["id", "name"], rowCount: 2, previewRows: [["1", "Ada"]] });
    await flush();
    expect(elements.nameInput.value).toBe("first");
    expect(elements.importButton.disabled).toBe(false);
  });
});
