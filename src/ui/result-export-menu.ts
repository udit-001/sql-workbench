import type { ResultSet } from "../bench-kit/engine";
import { formatCount } from "../bench-kit/format";
import {
  RESULT_FORMATS,
  exportResult,
  type ExportFormat,
} from "../bench-kit/result-export";

export interface ResultExportOptions {
  outcome: ResultSet;
  label?: string;
  setStatus(text: string): void;
}

/** Returns null when outcome.columns.length === 0. */
export function createResultExportMenu(options: ResultExportOptions): HTMLElement | null {
  const { outcome, setStatus } = options;
  if (outcome.columns.length === 0) return null;

  const toolbar = document.createElement("div");
  toolbar.className = "result-export";

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "result-export-toggle";
  toggle.textContent = options.label ?? "Export";
  toggle.setAttribute("aria-haspopup", "menu");
  toggle.setAttribute("aria-expanded", "false");

  const menu = document.createElement("div");
  menu.className = "result-export-menu";
  menu.setAttribute("role", "menu");
  let open = false;

  function setOpen(next: boolean): void {
    open = next;
    menu.classList.toggle("on", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function close(): void {
    setOpen(false);
  }

  toggle.addEventListener("click", () => {
    setOpen(!open);
  });

  toolbar.addEventListener("keydown", (event) => {
    if ((event as KeyboardEvent).key !== "Escape" || !open) return;
    event.preventDefault();
    close();
    toggle.focus();
  });

  function copiedStatus(label: string): string {
    const base = `Copied ${label}`;
    if (!outcome.truncated) return base;
    return `${base} (first ${formatCount(outcome.rows.length)} of ${formatCount(outcome.rowCount)} rows)`;
  }

  async function copy(format: ExportFormat): Promise<void> {
    const { text } = exportResult(outcome, format.id);
    const copied = await writeClipboard(text, toolbar);
    setStatus(copied ? copiedStatus(format.label) : "Could not copy — clipboard blocked");
  }

  function download(format: ExportFormat): void {
    const exported = exportResult(outcome, format.id);
    const blob = new Blob([exported.text], { type: exported.mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = exported.filename;
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus(`Saved ${exported.filename}`);
  }

  function buildRow(format: ExportFormat): HTMLElement {
    const row = document.createElement("div");
    row.className = "result-export-row";
    row.setAttribute("role", "none");

    const label = document.createElement("span");
    label.className = "result-export-label";
    label.textContent = format.label;

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "result-export-action";
    copyButton.setAttribute("role", "menuitem");
    copyButton.textContent = "Copy";
    copyButton.setAttribute("aria-label", `Copy as ${format.label}`);
    copyButton.addEventListener("click", () => {
      close();
      void copy(format);
    });

    const downloadButton = document.createElement("button");
    downloadButton.type = "button";
    downloadButton.className = "result-export-action";
    downloadButton.setAttribute("role", "menuitem");
    downloadButton.textContent = "Download";
    downloadButton.setAttribute("aria-label", `Download as ${format.label}`);
    downloadButton.addEventListener("click", () => {
      close();
      download(format);
    });

    row.append(label, copyButton, downloadButton);
    return row;
  }

  for (const format of RESULT_FORMATS) {
    menu.append(buildRow(format));
  }

  toolbar.append(toggle, menu);
  return toolbar;
}

async function writeClipboard(text: string, mount: HTMLElement): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard API blocked - fall through to the legacy copy path.
  }
  return legacyCopy(text, mount);
}

function legacyCopy(text: string, mount: HTMLElement): boolean {
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    (document.body ?? mount).append(textarea);
    textarea.select();
    const copied = document.execCommand?.("copy") === true;
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}
