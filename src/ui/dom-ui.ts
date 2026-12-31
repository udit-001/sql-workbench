import type { Outcome, QueryOutcome } from "../bench-kit/engine";
import type { BenchAction, BenchUi, BenchVerdict } from "../bench-kit/bench";
import { formatCount } from "../bench-kit/format";
import { explainSqlError, type ErrorContext } from "../bench-kit/error-help";
import { recoveryDoneMessage } from "../bench-kit/recovery";
import { createResultExportMenu } from "./result-export-menu";

export interface UiFeedback {
  setStatus(text: string): void;
  showStopped(): void;
  showBootError(message: string): void;
  clearResults(): void;
}

/**
 * BenchUi implementation rendering outcomes into the results pane and run
 * stats into the bottom statusbar. Values reach the DOM via textContent
 * only — SQL output is never parsed as HTML. NULL is rendered visibly
 * distinct from empty string (spec user story 7).
 */
export class DomUi implements BenchUi, UiFeedback {
  private readonly runButton: HTMLButtonElement;
  private readonly checkButton: HTMLButtonElement | null;
  private readonly stopButton: HTMLButtonElement | null;
  private readonly results: HTMLElement;
  private readonly statusbar: HTMLElement;
  /** Problem verdict surface (LEARN-236); null when the host renders
      its own verdict (BenchUi.showVerdict is optional). */
  private readonly verdict: HTMLElement | null;
  private running = false;
  private runningAction: BenchAction = "run";
  private blocked = false;
  private failed = false;
  private resultsPresent = false;

  constructor(
    runButton: HTMLButtonElement,
    results: HTMLElement,
    statusbar: HTMLElement,
    verdict?: HTMLElement,
    /** Live schema snapshot for did-you-mean suggestions on SQL errors. */
    private readonly errorContext?: () => ErrorContext,
    checkButton?: HTMLButtonElement,
    stopButton?: HTMLButtonElement,
    private readonly onResultsChange?: (present: boolean) => void,
    /** Slot in the Results/Diagram/History bar where the export menu mounts. */
    private readonly exportSlot?: HTMLElement | null,
    private readonly canRun: () => boolean = () => true,
  ) {
    this.runButton = runButton;
    this.results = results;
    this.statusbar = statusbar;
    this.verdict = verdict ?? null;
    this.checkButton = checkButton ?? null;
    this.stopButton = stopButton ?? null;
  }

  private markResults(present: boolean): void {
    if (this.resultsPresent === present) return;
    this.resultsPresent = present;
    this.onResultsChange?.(present);
  }

  private syncRunButton(): void {
    const disabled = this.running || this.blocked || this.failed || !this.canRun();
    this.runButton.disabled = disabled;
    this.runButton.textContent =
      this.running && this.runningAction === "run" ? "Running…" : "▸ Run query";
    if (this.checkButton) {
      this.checkButton.disabled = disabled;
      this.checkButton.textContent =
        this.running && this.runningAction === "check" ? "Checking…" : "Check answer";
    }
    if (this.stopButton) {
      this.stopButton.hidden = !this.running;
    }
  }

  setRunning(running: boolean, action: BenchAction = "run"): void {
    this.running = running;
    if (running) this.runningAction = action;
    this.syncRunButton();
    if (running) {
      this.results.setAttribute("aria-busy", "true");
      this.setStatus(action === "check" ? "Checking…" : "Running…");
    } else {
      this.results.removeAttribute("aria-busy");
    }
  }

  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    this.syncRunButton();
  }

  syncAvailability(): void {
    this.syncRunButton();
  }

  showOutcome(outcome: Outcome): void {
    this.results.replaceChildren(
      outcome.kind === "ok" ? renderOk(outcome) : this.renderError(outcome.message),
    );
    this.syncExport(outcome);
    this.markResults(true);
    this.setStatus(
      outcome.kind === "ok"
        ? describeOk(outcome)
        : "Query failed — see the message above",
    );
  }

  clearResults(): void {
    this.results.replaceChildren();
    this.syncExport(undefined);
    this.markResults(false);
  }

  /** Result export lives in the tab bar and follows the result's lifetime. */
  private syncExport(outcome: Outcome | undefined): void {
    if (!this.exportSlot) return;
    this.exportSlot.replaceChildren();
    if (outcome?.kind !== "ok") return;
    const menu = createResultExportMenu({
      outcome,
      setStatus: (text) => this.setStatus(text),
    });
    if (menu) this.exportSlot.append(menu);
  }

  /** After Stop, replace a previous query's table so its rows cannot be
      mistaken for the stopped query's output. */
  showStopped(): void {
    if (!this.results.querySelector("table")) return;
    const note = document.createElement("div");
    note.className = "schema-empty";
    note.style.padding = "14px 16px";
    note.textContent = recoveryDoneMessage("stop");
    this.results.replaceChildren(note);
    this.syncExport(undefined);
    this.markResults(true);
  }

  /** Problem verdict (LEARN-236): pass / miss with comparator detail.
      undefined clears the box (a swapped slot starts fresh). Verbatim
      SQL errors stay in the results pane — the verdict only grades. */
  showVerdict(verdict: BenchVerdict | undefined): void {
    if (!this.verdict) return;
    if (verdict === undefined) {
      this.verdict.hidden = true;
      this.verdict.replaceChildren();
      return;
    }
    const box = document.createElement("div");
    box.className = `verdict-box ${verdict.outcome === "pass" ? "pass" : "miss"}${verdict.stale ? " stale" : ""}`;
    const mark = document.createElement("span");
    mark.textContent = verdict.outcome === "pass" ? "\u2713 Passed" : "\u2717 Miss";
    box.append(mark);
    if (verdict.stale) {
      const label = document.createElement("span");
      label.className = "verdict-stale";
      label.textContent = "From your last check";
      box.append(label);
    }
    if (verdict.outcome === "miss" && verdict.detail) {
      const detail = document.createElement("span");
      detail.className = "verdict-detail";
      detail.textContent = verdict.detail;
      box.append(detail);
    }
    if (verdict.note) {
      const note = document.createElement("span");
      note.className = "verdict-note";
      note.textContent = verdict.note;
      box.append(note);
    }
    this.verdict.replaceChildren(box);
    this.verdict.hidden = false;
  }

  /** Infrastructural messages that aren't tied to a query run. */
  setStatus(text: string): void {
    this.statusbar.textContent = text;
  }

  /** Infrastructural failure (worker/WASM/fixture) — not a learner SQL error.
   *  The message carries its own fix; no generic tail here. */
  showBootError(message: string): void {
    const panel = document.createElement("div");
    panel.className = "boot-error";
    panel.textContent = message;
    this.results.replaceChildren(panel);
    this.syncExport(undefined);
    this.markResults(true);
    this.failed = true;
    this.setBlocked(true);
    this.setStatus("Setup failed");
  }
  /**
   * Friendly diagnosis first (when the error matches a known pattern);
   * full mode keeps the verbatim message one toggle away — card mode
   * shows the simplified view only (LEARN-211).
   */
  private renderError(message: string): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "error-panel";

    const verbatimCode = document.createElement("code");
    verbatimCode.textContent = message;

    const hint = explainSqlError(
      message,
      this.errorContext?.() ?? { tables: [], columns: [] },
    );
    if (!hint) {
      const label = document.createElement("span");
      label.className = "error-label";
      label.textContent = "SQLite error";
      panel.append(label, verbatimCode);
      return panel;
    }

    const hintBox = document.createElement("div");
    hintBox.className = "error-hint";
    const title = document.createElement("div");
    title.className = "error-hint-title";
    title.textContent = hint.title;
    hintBox.append(title);
    if (hint.suggestion) {
      const suggestion = document.createElement("div");
      suggestion.className = "error-suggestion";
      suggestion.textContent = hint.suggestion;
      hintBox.append(suggestion);
    }

    const originalWrap = document.createElement("div");
    originalWrap.className = "error-original";
    originalWrap.hidden = true;
    originalWrap.append(verbatimCode);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "error-toggle";
    toggle.textContent = "Show original message";
    toggle.addEventListener("click", () => {
      const showOriginal = originalWrap.hidden;
      originalWrap.hidden = !showOriginal;
      hintBox.hidden = showOriginal;
      toggle.textContent = showOriginal ? "Explain this error" : "Show original message";
    });

    panel.append(hintBox, originalWrap, toggle);
    return panel;
  }
}

function describeOk(outcome: QueryOutcome): string {
  const parts = [
    `${formatCount(outcome.rowCount)} row${outcome.rowCount === 1 ? "" : "s"}`,
    `${outcome.ms} ms`,
  ];
  parts.push(
    outcome.truncated
      ? `showing first ${formatCount(outcome.rows.length)}`
      : "showing all",
  );
  if (!outcome.truncated && outcome.rows.length === 0 && outcome.columns.length > 0) {
    parts.splice(2, 0, "no matching rows");
  } else if (!outcome.truncated && outcome.rows.length === 0 && outcome.columns.length === 0) {
    parts.push("statement executed");
  }
  return parts.join(" · ");
}

function renderOk(outcome: QueryOutcome): DocumentFragment {
  const frag = document.createDocumentFragment();
  if (outcome.columns.length === 0) {
    const note = document.createElement("div");
    note.className = "schema-empty";
    note.style.padding = "14px 16px";
    note.textContent = "Statement executed — no rows to show.";
    frag.append(note);
    return frag;
  }

  const table = document.createElement("table");
  table.className = "grid";

  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const name of outcome.columns) {
    const th = document.createElement("th");
    th.textContent = name;
    th.scope = "col";
    headRow.append(th);
  }
  head.append(headRow);

  const body = document.createElement("tbody");
  for (const row of outcome.rows) {
    const tr = document.createElement("tr");
    for (const value of row) {
      const td = document.createElement("td");
      if (value === null || value === undefined) {
        const nullMark = document.createElement("span");
        nullMark.className = "null";
        nullMark.textContent = "NULL";
        td.append(nullMark);
      } else if (value instanceof Uint8Array) {
        td.textContent = `<blob ${value.length} bytes>`;
      } else {
        td.textContent = String(value);
        // Long values are ellipsised by CSS — keep the full text reachable.
        if (String(value).length > 40) td.title = String(value);
      }
      tr.append(td);
    }
    body.append(tr);
  }

  table.append(head, body);
  frag.append(table);
  return frag;
}
