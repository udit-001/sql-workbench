import { afterEach, describe, expect, it, vi } from "vitest";
import type { CsvAnalysis } from "../src/bench-kit/csv";
import type { CsvAnalyzer } from "../src/bench-kit/csv-worker";
import { ImportRecoveryError, type ImportSelection } from "../src/ui/import-modal";
import {
  deferred,
  flush,
  restoreGlobals,
  setupImportModal,
  type FakeElement,
} from "./import-dom";

afterEach(restoreGlobals);

const CSV = "id,name\n1,Ada\n2,Lin";

describe("ImportModal import lifecycle", () => {
  it("is a no-op for close and Escape while an import is in flight", async () => {
    const { document, elements, modal, flushTimers } = setupImportModal();
    const gate = deferred();
    let received: ImportSelection | undefined;
    let importedHookRan = false;
    let closingWhenHookRan = false;

    modal.onExecute(
      (selection) => {
        received = selection;
        return gate.promise;
      },
      () => {
        importedHookRan = true;
        closingWhenHookRan = elements.overlay.classList.contains("closing");
      },
    );
    await modal.openFor("people.csv", CSV);

    elements.importButton.dispatch("click");

    expect(received?.tableName).toBe("people");
    expect(elements.importButton.disabled).toBe(true);
    expect(elements.importButton.textContent).toBe("Importing…");
    expect(elements.cancelButton.disabled).toBe(true);
    expect(elements.nameInput.disabled).toBe(true);

    modal.close();
    document.dispatchKey("Escape");
    elements.cancelButton.dispatch("click");
    expect(modal.isOpen()).toBe(true);
    expect(elements.overlay.classList.contains("closing")).toBe(false);

    gate.resolve();
    await flush();

    expect(importedHookRan).toBe(true);
    expect(closingWhenHookRan).toBe(true);
    expect(elements.overlay.classList.contains("closing")).toBe(true);
    flushTimers();
    expect(modal.isOpen()).toBe(false);
  });

  it("moves focus into the modal, traps Tab, and returns focus to the trigger on Escape", async () => {
    const { document, elements, modal, flushTimers } = setupImportModal();
    const trigger = document.createElement();
    trigger.focus();

    await modal.openFor("people.csv", CSV);
    expect(document.activeElement).toBe(elements.nameInput);

    elements.delimiterSelect.focus();
    expect(document.dispatchKey("Tab").defaultPrevented).toBe(false);

    elements.importButton.focus();
    expect(document.dispatchKey("Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(elements.nameInput);

    expect(document.dispatchKey("Tab", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(elements.importButton);

    document.dispatchKey("Escape");
    expect(elements.overlay.classList.contains("closing")).toBe(true);
    expect(document.activeElement).toBe(trigger);
    flushTimers();
    expect(modal.isOpen()).toBe(false);
  });

  it("reopens the controls and shows the error in the open modal when an import fails", async () => {
    const { elements, modal, flushTimers } = setupImportModal();
    const gate = deferred();
    let importedHookRan = false;

    modal.onExecute(() => gate.promise, () => {
      importedHookRan = true;
    });
    await modal.openFor("people.csv", CSV);
    elements.importButton.dispatch("click");

    gate.reject(new Error("people is already in use — pick another table name."));
    await flush();

    expect(modal.isOpen()).toBe(true);
    expect(elements.overlay.classList.contains("closing")).toBe(false);
    expect(elements.errorBox.hidden).toBe(false);
    expect(elements.errorBox.textContent).toBe("people is already in use — pick another table name.");
    expect(elements.cancelButton.disabled).toBe(false);
    expect(elements.importButton.disabled).toBe(false);
    expect(elements.importButton.textContent).toBe("Import 2 rows");
    expect(elements.nameInput.disabled).toBe(false);
    expect(importedHookRan).toBe(false);

    modal.close();
    expect(elements.overlay.classList.contains("closing")).toBe(true);
    flushTimers();
    expect(modal.isOpen()).toBe(false);
  });

  it("renders a recovery action for recoverable errors and clears the error after it succeeds", async () => {
    const { document, elements, modal } = setupImportModal();
    const action = vi.fn(async () => {});
    modal.onExecute(async () => {
      throw new ImportRecoveryError("orders is already in use", "Use no sample data", action);
    });
    await modal.openFor("orders.csv", CSV);

    elements.importButton.dispatch("click");
    await flush();

    expect(modal.isOpen()).toBe(true);
    expect(elements.errorBox.hidden).toBe(false);
    const [text, button] = elements.errorBox.children as FakeElement[];
    expect(text?.textContent).toBe("orders is already in use");
    expect(button?.textContent).toBe("Use no sample data");

    button?.dispatch("click");
    await flush();

    expect(action).toHaveBeenCalledOnce();
    expect(elements.errorBox.hidden).toBe(true);
    expect(document.activeElement).toBe(elements.importButton);
    expect(modal.isOpen()).toBe(true);
  });

  it("keeps the recovery error visible and re-enables its action when recovery is cancelled", async () => {
    const { document, elements, modal } = setupImportModal();
    const action = vi.fn(async () => false);
    modal.onExecute(async () => {
      throw new ImportRecoveryError("orders is already in use", "Use no sample data", action);
    });
    await modal.openFor("orders.csv", CSV);

    elements.importButton.dispatch("click");
    await flush();
    const [, button] = elements.errorBox.children as FakeElement[];

    button?.dispatch("click");
    await flush();

    expect(action).toHaveBeenCalledOnce();
    expect(elements.errorBox.hidden).toBe(false);
    expect(button?.disabled).toBe(false);
    expect(button?.textContent).toBe("Use no sample data");
    expect(document.activeElement).not.toBe(elements.importButton);
    expect(modal.isOpen()).toBe(true);
  });

  it("clears a conflict error when the table name is edited", async () => {
    const { elements, modal } = setupImportModal();
    modal.onExecute(async () => {
      throw new Error("people is already in use — pick another table name.");
    });
    await modal.openFor("people.csv", CSV);

    elements.importButton.dispatch("click");
    await flush();
    expect(elements.errorBox.hidden).toBe(false);

    elements.nameInput.dispatch("input");

    expect(elements.errorBox.hidden).toBe(true);
    expect(elements.errorBox.textContent).toBe("");
  });

  it("runs the completion hook registered when the import started", async () => {
    const { elements, modal } = setupImportModal();
    const gate = deferred();
    const hooks: string[] = [];

    modal.onExecute(() => gate.promise, () => hooks.push("first"));
    await modal.openFor("first.csv", CSV);
    elements.importButton.dispatch("click");

    modal.onExecute(() => Promise.resolve(), () => hooks.push("second"));
    gate.resolve();
    await flush();

    expect(hooks).toEqual(["first"]);
  });

  it("shows reading progress and keeps Import disabled until the analysis lands", async () => {
    const gate = deferred();
    let onProgress: ((percent: number) => void) | undefined;
    const analyzer: CsvAnalyzer = {
      analyze(_text, _options, progress) {
        onProgress = progress;
        return gate.promise.then(() => ({
          columns: ["id", "name"],
          rowCount: 2,
          previewRows: [
            ["1", "Ada"],
            ["2", "Lin"],
          ],
        }));
      },
      cancel() {},
    };
    const { elements, modal } = setupImportModal(analyzer);

    await modal.openFor("people.csv", CSV);
    expect(elements.importButton.disabled).toBe(true);
    expect(elements.fileMeta.textContent).toContain("Reading file… 0%");
    onProgress?.(45);
    expect(elements.fileMeta.textContent).toContain("Reading file… 45%");

    gate.resolve();
    await flush();
    expect(elements.importButton.disabled).toBe(false);
    expect(elements.importButton.textContent).toBe("Import 2 rows");
    const meta = elements.fileMeta.children
      .map((child) => (typeof child === "string" ? child : (child as { textContent: string }).textContent))
      .join("");
    expect(meta).toContain("2 rows × 2 columns");
  });

  it("cancels an in-flight read on Cancel and reports the closed modal", async () => {
    const gate = deferred<CsvAnalysis>();
    const cancel = vi.fn();
    const analyzer: CsvAnalyzer = {
      analyze: () => gate.promise,
      cancel,
    };
    const { elements, modal, flushTimers } = setupImportModal(analyzer);
    let closed = 0;
    modal.onClosed(() => closed++);

    await modal.openFor("people.csv", CSV);
    elements.cancelButton.dispatch("click");
    expect(cancel).toHaveBeenCalledOnce();
    expect(closed).toBe(1);
    expect(elements.overlay.classList.contains("closing")).toBe(true);
    gate.reject(new Error("cancelled"));
    await flush();
    expect(elements.errorBox.hidden).toBe(true);
    flushTimers();
    expect(modal.isOpen()).toBe(false);
  });
});
