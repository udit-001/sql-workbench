import { parseCsv, sanitizeTableName, type ParsedCsv } from "../bench-kit/csv";
import { formatCount } from "../bench-kit/format";

export interface ImportSelection {
  tableName: string;
  parsed: ParsedCsv;
  csvText: string;
  delimiter: string;
  hasHeader: boolean;
  rows: number;
}

/**
 * The Import CSV modal (LEARN-204): file meta, preview rows,
 * auto-derived sanitized table name, delimiter/header overrides.
 * Pure presentation + state; the caller executes the resulting script.
 */
export class ImportModal {
  private readonly overlay: HTMLElement;
  private readonly fileMeta: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly delimiterSelect: HTMLSelectElement;
  private readonly headerCheckbox: HTMLInputElement;
  private readonly importButton: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private readonly cancelAllButton: HTMLButtonElement;
  private readonly errorBox: HTMLElement;

  private csvText = "";
  private filename = "";
  private importing = false;
  private onImport: ((selection: ImportSelection) => Promise<void>) | undefined;
  private onImported: (() => void) | undefined;
  private onClosedHook: (() => void) | undefined;
  private onCancelAllHook: (() => void) | undefined;
  private hideTimer: number | undefined;
  private opener: HTMLElement | null = null;

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen()) return;
    if (event.key === "Escape") {
      this.close();
      return;
    }
    if (event.key === "Tab") this.trapTab(event);
  };

  constructor(elements: {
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
  }) {
    this.overlay = elements.overlay;
    this.fileMeta = elements.fileMeta;
    this.preview = elements.preview;
    this.nameInput = elements.nameInput;
    this.delimiterSelect = elements.delimiterSelect;
    this.headerCheckbox = elements.headerCheckbox;
    this.importButton = elements.importButton;
    this.cancelButton = elements.cancelButton;
    this.cancelAllButton = elements.cancelAllButton;
    this.errorBox = elements.errorBox;
    this.cancelButton.addEventListener("click", () => this.close());
    this.cancelAllButton.addEventListener("click", () => this.onCancelAllHook?.());
    this.setQueued(0);
    this.overlay.addEventListener("click", (event) => {
      if (event.target === this.overlay) this.close();
    });
    document.addEventListener("keydown", this.onKeyDown);
    for (const control of [this.delimiterSelect, this.headerCheckbox]) {
      control.addEventListener("change", () => this.refresh());
    }
    this.importButton.addEventListener("click", () => {
      void this.submit();
    });
  }

  isOpen(): boolean {
    return this.overlay.classList.contains("on");
  }

  /** Open the modal for a freshly-read CSV file. */
  async openFor(filename: string, csvText: string): Promise<void> {
    this.csvText = csvText;
    this.filename = filename;
    this.opener = (this.overlay.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
    const stem = filename.replace(/\.[^.]+$/, "");
    this.nameInput.value = sanitizeTableName(stem);
    this.delimiterSelect.value = detectDelimiter(csvText);
    this.headerCheckbox.checked = true;
    this.errorBox.hidden = true;
    this.refresh();
    this.cancelPendingHide();
    this.overlay.classList.remove("closing");
    this.overlay.classList.add("on");
    this.nameInput.focus();
  }

  close(): void {
    if (!this.isOpen() || this.importing) return;
    this.cancelPendingHide();
    this.overlay.classList.add("closing");
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = undefined;
      this.overlay.classList.remove("on", "closing");
    }, 200);
    this.onImport = undefined;
    this.onImported = undefined;
    this.csvText = "";
    this.filename = "";
    this.opener?.focus();
    this.opener = null;
    this.onClosedHook?.();
  }

  private cancelPendingHide(): void {
    if (this.hideTimer === undefined) return;
    window.clearTimeout(this.hideTimer);
    this.hideTimer = undefined;
  }

  /** Remove the document-level listener — for teardown of a mounted bench. */
  dispose(): void {
    document.removeEventListener("keydown", this.onKeyDown);
  }

  /** Keep Tab cycling inside the modal while it blocks the bench. */
  private trapTab(event: KeyboardEvent): void {
    const focusables = [
      ...this.overlay.querySelectorAll<HTMLElement>(
        "button, input, select, [tabindex]:not([tabindex='-1'])",
      ),
    ].filter((el) => !el.hasAttribute("disabled") && !el.hidden);
    if (focusables.length === 0) return;
    const first = focusables[0] as HTMLElement;
    const last = focusables[focusables.length - 1] as HTMLElement;
    const active = (this.overlay.getRootNode() as Document | ShadowRoot)
      .activeElement as Element | null;
    const inside = active !== null && this.overlay.contains(active);
    if (event.shiftKey && (!inside || active === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Registers the execute callback and optional post-success hook; set fresh on every open. */
  onExecute(callback: (selection: ImportSelection) => Promise<void>, onImported?: () => void): void {
    this.onImport = callback;
    this.onImported = onImported;
  }

  onClosed(callback: () => void): void {
    this.onClosedHook = callback;
  }

  /** Register the queue's cancel-all action and show/hide its button. */
  onCancelAll(callback: () => void): void {
    this.onCancelAllHook = callback;
  }

  setQueued(count: number): void {
    this.cancelAllButton.hidden = count === 0;
    this.cancelAllButton.disabled = count === 0;
    this.cancelAllButton.title =
      count > 0
        ? `Drop the ${count} queued file${count === 1 ? "" : "s"} — the current file still finishes`
        : "No queued files";
  }

  refresh(): void {
    if (!this.csvText) return;
    const sizeKb = (new Blob([this.csvText]).size / 1024).toFixed(1);
    try {
      const parsed = parseCsv(this.csvText, {
        delimiter: this.delimiter(),
        hasHeader: this.headerCheckbox.checked,
      });
      this.fileMeta.replaceChildren();
      this.fileMeta.append(
        `${this.filename} · ${sizeKb} kB · `,
        strong(`${formatCount(parsed.rows.length)} rows × ${parsed.columns.length} columns`),
        " detected",
      );
      this.renderPreview(parsed);
      this.errorBox.hidden = true;
      this.importButton.disabled = false;
      this.importButton.textContent =
        `Import ${formatCount(parsed.rows.length)} row${parsed.rows.length === 1 ? "" : "s"}`;
    } catch (err) {
      this.errorBox.textContent = (err as Error)?.message ?? String(err);
      this.errorBox.hidden = false;
      this.preview.replaceChildren();
      this.fileMeta.textContent = `${this.filename} · ${sizeKb} kB`;
      this.importButton.disabled = true;
      this.importButton.textContent = "Import";
    }
  }

  private setImporting(importing: boolean): void {
    this.importing = importing;
    this.importButton.disabled = importing;
    this.cancelButton.disabled = importing;
    this.nameInput.disabled = importing;
    this.delimiterSelect.disabled = importing;
    this.headerCheckbox.disabled = importing;
    if (importing) this.importButton.textContent = "Importing…";
  }

  private async submit(): Promise<void> {
    if (this.importing || !this.onImport || !this.csvText) return;
    const name = sanitizeTableName(this.nameInput.value);
    let parsed: ParsedCsv;
    try {
      parsed = parseCsv(this.csvText, {
        delimiter: this.delimiter(),
        hasHeader: this.headerCheckbox.checked,
      });
    } catch (err) {
      this.showError((err as Error)?.message ?? String(err));
      return;
    }
    const onImported = this.onImported;
    this.setImporting(true);
    try {
      await this.onImport({
        tableName: name,
        parsed,
        csvText: this.csvText,
        delimiter: this.delimiter(),
        hasHeader: this.headerCheckbox.checked,
        rows: parsed.rows.length,
      });
    } catch (err) {
      this.setImporting(false);
      this.refresh();
      this.showError((err as Error)?.message ?? String(err));
      return;
    }
    this.setImporting(false);
    this.close();
    onImported?.();
  }

  private showError(message: string): void {
    this.errorBox.textContent = message;
    this.errorBox.hidden = false;
  }

  private delimiter(): string {
    const value = this.delimiterSelect.value;
    return value === "\\t" ? "\t" : value;
  }

  private renderPreview(parsed: ParsedCsv): void {
    const table = document.createElement("table");
    const headRow = document.createElement("tr");
    for (const column of parsed.columns) {
      const th = document.createElement("th");
      th.textContent = column;
      headRow.append(th);
    }
    table.append(headRow);

    const shown = parsed.rows.slice(0, 5);
    for (const row of shown) {
      const tr = document.createElement("tr");
      for (const value of row) {
        const td = document.createElement("td");
        td.textContent = value === "" ? "NULL" : value;
        if (value === "") td.className = "null";
        tr.append(td);
      }
      table.append(tr);
    }
    this.preview.replaceChildren(table);
  }
}

/** Pick whichever candidate delimiter appears most in the first line. */
export function detectDelimiter(text: string): string {
  const newlineAt = text.indexOf("\n");
  const firstLine = newlineAt === -1 ? text : text.slice(0, newlineAt);
  let best = ",";
  let bestCount = -1;
  for (const candidate of [",", ";", "\t"]) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best === "\t" ? "\\t" : best;
}

function strong(text: string): HTMLElement {
  const el = document.createElement("b");
  el.textContent = text;
  return el;
}
