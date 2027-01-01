import type { Engine } from "../bench-kit/engine";
import { formatCount } from "../bench-kit/format";
import type { SchemaTable } from "../bench-kit/schema";
import { lastResult } from "../bench-kit/run-outcome";
import { loadTablePreview } from "../bench-kit/table-preview";
import { renderResultTable } from "./result-table";

export interface TablePreviewElements {
  overlay: HTMLElement;
  title: HTMLElement;
  meta: HTMLElement;
  body: HTMLElement;
  closeButton: HTMLButtonElement;
}

export interface TablePreviewModal {
  open(table: SchemaTable): Promise<void>;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

export function createTablePreviewModal(
  elements: TablePreviewElements,
  engine: Engine,
): TablePreviewModal {
  const { overlay, title, meta, body, closeButton } = elements;
  let opener: HTMLElement | null = null;
  let request = 0;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  function root(): Document | ShadowRoot {
    return overlay.getRootNode() as Document | ShadowRoot;
  }

  function cancelHide(): void {
    if (hideTimer === undefined) return;
    clearTimeout(hideTimer);
    hideTimer = undefined;
  }

  function close(): void {
    if (!overlay.classList.contains("on")) return;
    request++;
    cancelHide();
    overlay.classList.remove("on");
    overlay.classList.add("closing");
    hideTimer = setTimeout(() => {
      hideTimer = undefined;
      overlay.classList.remove("closing");
    }, 200);
    const returnTo = opener;
    opener = null;
    returnTo?.focus();
  }

  function rowSummary(rowCount: number, shown: number): string {
    if (shown === 0) return "No rows";
    if (rowCount > shown) {
      return `First ${formatCount(shown)} of ${formatCount(rowCount)} rows`;
    }
    return `${formatCount(shown)} row${shown === 1 ? "" : "s"}`;
  }

  function showError(message: string): void {
    const panel = document.createElement("div");
    panel.className = "error-panel";
    const label = document.createElement("span");
    label.className = "error-label";
    label.textContent = "SQLite error";
    const code = document.createElement("code");
    code.textContent = message;
    panel.append(label, code);
    body.replaceChildren(panel);
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!overlay.classList.contains("on")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      closeButton.focus();
    }
  };

  const onOverlayClick = (event: MouseEvent): void => {
    if (event.target === overlay) close();
  };

  const onClose = (): void => close();

  document.addEventListener("keydown", onKeyDown, true);
  overlay.addEventListener("click", onOverlayClick);
  closeButton.addEventListener("click", onClose);

  async function open(table: SchemaTable): Promise<void> {
    const wasOpen = overlay.classList.contains("on");
    const token = ++request;
    if (!wasOpen) {
      opener = (root().activeElement ?? document.activeElement) as HTMLElement | null;
    }
    title.textContent = table.name;
    meta.textContent = "Loading rows…";
    body.replaceChildren();
    cancelHide();
    overlay.classList.remove("closing");
    overlay.classList.add("on");
    closeButton.focus();

    const outcome = await loadTablePreview(engine, table.name);
    if (token !== request) return;
    if (outcome.kind === "error") {
      meta.textContent = "Could not load rows";
      showError(outcome.message);
      return;
    }
    const result = lastResult(outcome);
    const rows = result?.rows ?? [];
    meta.textContent = rowSummary(table.rowCount, rows.length);
    if (rows.length === 0) {
      const empty = document.createElement("div");
      empty.className = "schema-empty";
      empty.textContent = "This table has no rows.";
      body.replaceChildren(empty);
      return;
    }
    if (result) body.replaceChildren(renderResultTable(result));
  }

  return {
    open,
    close,
    isOpen: () => overlay.classList.contains("on"),
    dispose() {
      cancelHide();
      overlay.classList.remove("closing");
      document.removeEventListener("keydown", onKeyDown, true);
      overlay.removeEventListener("click", onOverlayClick);
      closeButton.removeEventListener("click", onClose);
    },
  };
}
