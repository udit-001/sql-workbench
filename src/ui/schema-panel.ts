import type { SchemaTable } from "../bench-kit/schema";
import { formatCount } from "../bench-kit/format";

export class SchemaPanel {
  private readonly collapsed = new Set<string>();
  private tables: SchemaTable[] = [];
  private datasetTitle = "";
  private confirming: string | null = null;
  private pendingFocus: { key: string; className: string } | null = null;
  private documentEscapeAttached = false;

  private readonly onEscape = (event: Event): void => {
    if ((event as KeyboardEvent).key !== "Escape" || this.confirming === null) return;
    event.preventDefault?.();
    this.cancelConfirm(this.confirming);
  };

  constructor(
    private readonly container: HTMLElement,
    private readonly onInsertColumn: (column: string) => void,
    private readonly onRemoveTable?: (table: string) => void,
  ) {
    this.container.addEventListener("keydown", this.onEscape);
  }

  render(tables: SchemaTable[], datasetTitle: string): void {
    this.tables = tables;
    this.datasetTitle = datasetTitle;
    this.container.replaceChildren();

    const label = document.createElement("div");
    label.className = "ds-label";
    label.textContent = `Tables · ${datasetTitle}`;
    this.container.append(label);

    for (const name of this.collapsed) {
      if (!tables.some((table) => table.name.toLowerCase() === name)) {
        this.collapsed.delete(name);
      }
    }
    if (
      this.confirming !== null &&
      !tables.some((table) => table.yours && table.name.toLowerCase() === this.confirming)
    ) {
      this.confirming = null;
    }

    if (tables.length === 0) {
      const empty = document.createElement("div");
      empty.className = "schema-empty";
      empty.textContent = "No tables yet — run some CREATE TABLE statements.";
      this.container.append(empty);
      this.pendingFocus = null;
      this.syncDocumentEscape();
      return;
    }

    for (const table of tables) {
      const key = table.name.toLowerCase();
      const pendingFocus = this.pendingFocus?.key === key ? this.pendingFocus.className : null;
      const block = document.createElement("div");
      block.className = this.collapsed.has(key) ? "tbl" : "tbl open";

      const header = document.createElement("div");
      header.className = "tbl-head";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "tbl-toggle";
      const chev = document.createElement("span");
      chev.className = "chev";
      chev.textContent = "▶";
      const name = document.createElement("span");
      name.className = "tbl-name";
      name.textContent = table.name;
      let focusTarget: HTMLElement | null = null;

      if (table.yours) {
        name.title = table.yoursTitle ?? "Imported from your CSV — saved in this browser";
        const badge = document.createElement("span");
        badge.className = "badge-you";
        badge.textContent = "yours";
        toggle.append(chev, name, badge);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "col-del";
        remove.textContent = "✕";
        remove.title = `Remove ${table.name} and its stored CSV`;
        remove.setAttribute("aria-label", `Remove table ${table.name}`);
        remove.addEventListener("click", () => {
          this.confirming = key;
          this.pendingFocus = { key, className: "confirm-cancel" };
          this.render(this.tables, this.datasetTitle);
        });
        header.append(toggle, remove);
        if (pendingFocus === "col-del") focusTarget = remove;
      } else {
        toggle.append(chev, name);
        header.append(toggle);
      }

      const count = document.createElement("span");
      count.className = "ty";
      count.title = "rows in table";
      count.style.marginLeft = "auto";
      count.textContent = formatCount(table.rowCount);
      toggle.append(count);
      toggle.addEventListener("click", () => {
        const open = block.classList.toggle("open");
        if (open) this.collapsed.delete(key);
        else this.collapsed.add(key);
        this.measureCols(cols);
      });

      const cols = document.createElement("div");
      cols.className = "cols";
      for (const column of table.columns) {
        const col = document.createElement("button");
        col.type = "button";
        col.className = "col";
        col.title = `Insert ${column.name}`;
        const colName = document.createElement("span");
        colName.className = "col-name";
        colName.textContent = column.name;
        const colType = document.createElement("span");
        colType.className = "ty";
        colType.textContent = column.type;
        col.append(colName, colType);
        col.addEventListener("click", () => this.onInsertColumn(column.name));
        cols.append(col);
      }

      let confirmRow: HTMLElement | null = null;
      if (this.confirming === key) {
        const confirm = this.confirmRow(table);
        confirmRow = confirm.row;
        if (pendingFocus === "confirm-cancel") focusTarget = confirm.cancel;
      }

      block.append(header, ...(confirmRow ? [confirmRow] : []), cols);
      this.container.append(block);
      focusTarget?.focus?.();
      // Measure only after the block is attached to the document. A
      // detached element has no layout, so scrollHeight reads 0 and the
      // open state would collapse.
      this.measureCols(cols);
    }
    this.pendingFocus = null;
    this.syncDocumentEscape();
  }

  private syncDocumentEscape(): void {
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    const shouldAttach = this.confirming !== null;
    if (shouldAttach === this.documentEscapeAttached) return;
    if (shouldAttach) document.addEventListener("keydown", this.onEscape);
    else document.removeEventListener("keydown", this.onEscape);
    this.documentEscapeAttached = shouldAttach;
  }

  private confirmRow(table: SchemaTable): { row: HTMLElement; cancel: HTMLElement } {
    const row = document.createElement("div");
    row.className = "tbl-confirm";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", `Remove table ${table.name}`);

    const prompt = document.createElement("span");
    prompt.className = "tbl-confirm-text";
    prompt.textContent = `Remove ${table.name}?`;

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "confirm-remove";
    confirm.textContent = "Remove";
    confirm.addEventListener("click", () => {
      this.confirming = null;
      this.onRemoveTable?.(table.name);
      this.render(this.tables, this.datasetTitle);
    });

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "confirm-cancel";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => this.cancelConfirm(table.name.toLowerCase()));

    row.append(prompt, confirm, cancel);
    return { row, cancel };
  }

  private cancelConfirm(key: string): void {
    if (this.confirming === null) return;
    this.confirming = null;
    this.pendingFocus = { key, className: "col-del" };
    this.render(this.tables, this.datasetTitle);
  }

  private measureCols(cols: HTMLElement): void {
    const wasOpen = cols.parentElement?.classList.contains("open") ?? true;
    const block = cols.parentElement;
    if (block && !wasOpen) block.classList.add("open");
    const h = cols.scrollHeight;
    if (block && !wasOpen) block.classList.remove("open");
    cols.style.setProperty("--cols-h", `${h}px`);
  }
}
