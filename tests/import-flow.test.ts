import { afterEach, describe, expect, it } from "vitest";
import { createImportFlow } from "../src/bench-kit/import-flow";
import type { ImportSelection } from "../src/ui/import-modal";
import { deferred, flush, restoreGlobals, setupImportModal } from "./import-dom";

afterEach(restoreGlobals);

const CSV = "id,name\n1,Ada\n2,Lin";

function csvFile(name: string): File {
  return new File([CSV], name);
}

describe("import flow", () => {
  it("gives a drop during an in-flight import its own modal afterwards", async () => {
    const { elements, modal } = setupImportModal();
    const gate = deferred();
    const started: string[] = [];
    let active = false;

    const flow = createImportFlow<ImportSelection>({
      modal,
      maxCsvBytes: 1024,
      maxCsvMb: 1,
      status: () => {},
      execute: (file) => {
        started.push(file.name);
        if (!active) {
          active = true;
          return gate.promise;
        }
        return Promise.resolve();
      },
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
});
