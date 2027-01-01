import type { Outcome, StatementOutcome } from "../bench-kit/engine";
import type { BenchAction, BenchUi, BenchVerdict } from "../bench-kit/bench";
import { formatCount } from "../bench-kit/format";
import { explainSqlError, type ErrorContext } from "../bench-kit/error-help";
import { recoveryDoneMessage } from "../bench-kit/recovery";
import { createResultExportMenu } from "./result-export-menu";
import { renderResultTable } from "./result-table";

export interface UiFeedback {
  setStatus(text: string): void;
  showStopped(): void;
  showBootError(message: string): void;
  clearResults(): void;
}

const STOP_TITLE = "Stop the query (resets your data changes)";
const CHECK_TITLE = "Check your answer against the original data";

function toggleStopping(button: HTMLButtonElement, stopping: boolean): void {
  if (stopping) button.setAttribute("data-stopping", "");
  else button.removeAttribute("data-stopping");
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
  private currentOutcome: Outcome | undefined;
  private activeStatementIndex = 0;
  private tabButtons: HTMLButtonElement[] = [];
  private activePanel: HTMLElement | null = null;
  private runningRendered = false;

  constructor(
    runButton: HTMLButtonElement,
    results: HTMLElement,
    statusbar: HTMLElement,
    verdict?: HTMLElement,
    /** Live schema snapshot for did-you-mean suggestions on SQL errors. */
    private readonly errorContext?: () => ErrorContext,
    checkButton?: HTMLButtonElement,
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
  }

  activeAction(): BenchAction | null {
    return this.running ? this.runningAction : null;
  }

  private markResults(present: boolean): void {
    if (this.resultsPresent === present) return;
    this.resultsPresent = present;
    this.onResultsChange?.(present);
  }

  private syncRunButton(): void {
    const idleDisabled = this.blocked || this.failed || !this.canRun();
    const runningRun = this.running && this.runningAction === "run";
    const runningCheck = this.running && this.runningAction === "check";
    this.runButton.disabled = !runningRun && (idleDisabled || runningCheck);
    this.runButton.textContent = runningRun ? "■ Stop" : "▸ Run query";
    this.runButton.title = runningRun ? STOP_TITLE : "";
    toggleStopping(this.runButton, runningRun);
    if (this.checkButton) {
      this.checkButton.disabled = !runningCheck && (idleDisabled || runningRun);
      this.checkButton.textContent = runningCheck ? "■ Stop" : "Check answer";
      this.checkButton.title = runningCheck ? STOP_TITLE : CHECK_TITLE;
      toggleStopping(this.checkButton, runningCheck);
    }
  }

  setRunning(running: boolean, action: BenchAction = "run"): void {
    this.running = running;
    if (running) this.runningAction = action;
    this.syncRunButton();
    if (running) {
      this.results.setAttribute("aria-busy", "true");
      this.setStatus(action === "check" ? "Checking…" : "Running…");
      this.renderRunning();
    } else {
      this.results.removeAttribute("aria-busy");
      if (this.runningRendered) {
        this.runningRendered = false;
        this.renderOutcome();
        if (this.currentOutcome) this.setStatus(this.statusForOutcome());
      }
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
    this.runningRendered = false;
    this.currentOutcome = outcome;
    this.activeStatementIndex = initialActiveIndex(outcome);
    this.renderOutcome();
    this.markResults(true);
    this.setStatus(this.statusForOutcome());
  }

  clearResults(): void {
    this.runningRendered = false;
    this.currentOutcome = undefined;
    this.activeStatementIndex = 0;
    this.tabButtons = [];
    this.activePanel = null;
    this.results.replaceChildren();
    this.syncExportFor();
    this.markResults(false);
  }

  private statusForOutcome(): string {
    const outcome = this.currentOutcome;
    if (!outcome) return "";
    if (outcome.kind === "error") return "Query failed — see the message above";
    const { statements } = outcome;
    const statement = statements[this.activeStatementIndex] ?? statements[0];
    return statement ? describeStatementStatus(statement) : describeEmptyStatus(outcome.ms);
  }

  private renderOutcome(): void {
    const outcome = this.currentOutcome;
    this.tabButtons = [];
    this.activePanel = null;
    if (!outcome) {
      this.results.replaceChildren();
      this.syncExportFor();
      return;
    }
    const { statements } = outcome;
    if (statements.length <= 1) {
      const statement = statements[0];
      this.results.replaceChildren(this.resultScroll(statement));
      this.syncExportFor(statement);
      return;
    }
    const tablist = resultTablist();
    statements.forEach((statement, index) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "result-tab";
      tab.id = `result-tab-${index}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", "result-panel");
      tab.title = statement.sql;
      tab.append(
        resultTabSpan("result-tab-label", `Query ${index + 1}`),
        resultTabSpan("result-tab-meta", resultTabMeta(statement)),
      );
      tab.addEventListener("click", () => this.selectStatement(index));
      tablist.append(tab);
      this.tabButtons.push(tab);
    });
    tablist.addEventListener("keydown", (event) => this.onTabKeyDown(event));
    const panel = document.createElement("div");
    panel.className = "result-panel";
    panel.id = "result-panel";
    panel.setAttribute("role", "tabpanel");
    this.activePanel = panel;
    const frag = document.createDocumentFragment();
    frag.append(tablist, panel);
    this.results.replaceChildren(frag);
    this.renderActiveStatement();
  }

  private renderActiveStatement(): void {
    const outcome = this.currentOutcome;
    if (!outcome || !this.activePanel) return;
    const index = this.activeStatementIndex;
    this.tabButtons.forEach((button, i) => {
      const selected = i === index;
      const failed = outcome.statements[i]?.kind === "error";
      button.className = ["result-tab", failed ? "failed" : "", selected ? "on" : ""]
        .filter(Boolean)
        .join(" ");
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
    });
    const statement = outcome.statements[index];
    this.activePanel.replaceChildren();
    if (!statement) {
      this.syncExportFor();
      return;
    }
    const caption = document.createElement("div");
    caption.className = "result-caption";
    const sql = document.createElement("span");
    sql.className = "result-sql";
    sql.textContent = oneLineSql(statement.sql);
    sql.title = statement.sql;
    const meta = document.createElement("span");
    meta.className = "result-meta";
    meta.textContent = statementMeta(statement);
    caption.append(sql, meta);
    this.activePanel.append(caption, this.resultScroll(statement));
    this.activePanel.setAttribute("aria-labelledby", `result-tab-${index}`);
    this.syncExportFor(statement, `Export · Query ${index + 1}`);
  }

  private renderRunning(): void {
    this.runningRendered = true;
    this.tabButtons = [];
    this.activePanel = null;
    const tablist = resultTablist();
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "result-tab running on";
    tab.id = "result-tab-running";
    tab.disabled = true;
    tab.tabIndex = -1;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", "true");
    const spinner = resultTabSpan("result-tab-spinner", "");
    spinner.setAttribute("aria-hidden", "true");
    tab.append(
      resultTabSpan("result-tab-label", "Query 1"),
      spinner,
      resultTabSpan("result-tab-meta", "Running"),
    );
    tablist.append(tab);
    this.results.replaceChildren(tablist);
    this.syncExportFor();
  }

  private selectStatement(index: number, focus = false): void {
    const outcome = this.currentOutcome;
    if (!outcome || index < 0 || index >= outcome.statements.length) return;
    this.activeStatementIndex = index;
    this.renderActiveStatement();
    if (focus) this.tabButtons[index]?.focus();
    if (outcome.kind === "ok") this.setStatus(this.statusForOutcome());
  }

  private onTabKeyDown(event: KeyboardEvent): void {
    const outcome = this.currentOutcome;
    if (!outcome || outcome.statements.length === 0) return;
    const count = outcome.statements.length;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (this.activeStatementIndex + 1) % count;
    else if (event.key === "ArrowLeft") next = (this.activeStatementIndex + count - 1) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next === null) return;
    event.preventDefault();
    this.selectStatement(next, true);
  }

  private resultScroll(statement: StatementOutcome | undefined): HTMLElement {
    const body = document.createElement("div");
    body.className = "result-scroll";
    body.tabIndex = 0;
    body.setAttribute("role", "region");
    body.setAttribute("aria-label", statement?.kind === "error" ? "Query error" : "Query result");
    if (statement) {
      body.append(
        statement.kind === "error"
          ? this.renderError(statement.message)
          : renderResultTable(statement),
      );
    } else {
      body.append(renderResultTable({ columns: [], rows: [] }));
    }
    return body;
  }

  private syncExportFor(statement?: StatementOutcome, label = "Export"): void {
    if (!this.exportSlot) return;
    this.exportSlot.replaceChildren();
    if (!statement || statement.kind !== "ok" || statement.columns.length === 0) return;
    const menu = createResultExportMenu({
      outcome: statement,
      label,
      setStatus: (text) => this.setStatus(text),
    });
    if (menu) this.exportSlot.append(menu);
  }

  /** After Stop, replace a previous query's table so its rows cannot be
      mistaken for the stopped query's output. */
  showStopped(): void {
    if (!this.runningRendered && !this.results.querySelector("table")) return;
    this.runningRendered = false;
    const note = document.createElement("div");
    note.className = "schema-empty";
    note.style.padding = "14px 16px";
    note.textContent = recoveryDoneMessage("stop");
    this.currentOutcome = undefined;
    this.activePanel = null;
    this.tabButtons = [];
    this.results.replaceChildren(note);
    this.syncExportFor();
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
    this.runningRendered = false;
    const panel = document.createElement("div");
    panel.className = "boot-error";
    panel.textContent = message;
    this.currentOutcome = undefined;
    this.activePanel = null;
    this.tabButtons = [];
    this.results.replaceChildren(panel);
    this.syncExportFor();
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

function initialActiveIndex(outcome: Outcome): number {
  const errorIndex = outcome.statements.findIndex((statement) => statement.kind === "error");
  if (errorIndex !== -1) return errorIndex;
  const resultIndex = outcome.statements.findIndex(
    (statement) => statement.kind === "ok" && statement.columns.length > 0,
  );
  return resultIndex === -1 ? 0 : resultIndex;
}

function resultTablist(): HTMLDivElement {
  const tablist = document.createElement("div");
  tablist.className = "result-tabs";
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Query results");
  return tablist;
}

function resultTabSpan(className: string, text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function rowCountLabel(count: number): string {
  return `${formatCount(count)} row${count === 1 ? "" : "s"}`;
}

function resultTabMeta(statement: StatementOutcome): string {
  if (statement.kind === "error") return "Failed";
  if (statement.truncated) {
    return `${formatCount(statement.rows.length)} of ${rowCountLabel(statement.rowCount)}`;
  }
  if (statement.columns.length === 0) return "No rows";
  return rowCountLabel(statement.rowCount);
}

function statementMeta(statement: StatementOutcome): string {
  if (statement.kind === "error") return "failed";
  if (statement.columns.length === 0) return "executed";
  const count = statement.truncated
    ? `first ${formatCount(statement.rows.length)} of ${rowCountLabel(statement.rowCount)}`
    : rowCountLabel(statement.rowCount);
  return `${count} · ${statement.ms} ms`;
}

function oneLineSql(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

function describeStatementStatus(statement: StatementOutcome): string {
  if (statement.kind === "error") return "failed";
  const parts = [rowCountLabel(statement.rowCount), `${statement.ms} ms`];
  if (!statement.truncated && statement.rows.length === 0 && statement.columns.length > 0) {
    parts.push("no matching rows");
  }
  parts.push(
    statement.truncated
      ? `showing first ${formatCount(statement.rows.length)}`
      : "showing all",
  );
  if (!statement.truncated && statement.rows.length === 0 && statement.columns.length === 0) {
    parts.push("statement executed");
  }
  return parts.join(" · ");
}

function describeEmptyStatus(ms: number): string {
  return describeStatementStatus({
    kind: "ok",
    sql: "",
    columns: [],
    rows: [],
    rowCount: 0,
    truncated: false,
    ms,
  });
}
