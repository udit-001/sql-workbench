import { afterEach, describe, expect, it } from "vitest";
import type { ImportSelection } from "../src/ui/import-modal";
import { deferred, flush, restoreGlobals, setupImportModal } from "./import-dom";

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
});
