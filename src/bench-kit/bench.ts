import type { Engine, Outcome } from "./engine";
import type { Problem, StepVerdict } from "./problem";
import { gradeProblem } from "./problem";

/**
 * DOM-free port the Bench orchestrator drives. The real implementation
 * renders into the page; tests substitute an in-memory recorder.
 */
export type BenchAction = "run" | "check";

/** A verdict as shown in the UI: a Check's result, marked stale when a
    later Run left it on screen. */
export interface BenchVerdict extends StepVerdict {
  /** True when a Run happened after this Check: kept visible but faded,
      labelled "From your last check". */
  stale?: boolean;
}

export interface BenchUi {
  /** Toggled around each run/check so the surface can show busy state. */
  setRunning(running: boolean, action?: BenchAction): void;
  /** Receives exactly one outcome per completed run/check. */
  showOutcome(outcome: Outcome): void;
  /** Receives the problem verdict after a Check (undefined clears it when
      no problem is set; a Run keeps the last verdict marked stale). */
  showVerdict?(verdict: BenchVerdict | undefined): void;
}

export const DIRTY_CHECK_NOTE =
  "Checked against the original data. You've changed your copy; Reset data to see the same result.";

export interface CheckResult {
  outcome: Outcome;
  verdict?: StepVerdict;
}

/**
 * Conservative "could this SQL change data?" classifier for UI state
 * hygiene: a Reset after only read-only runs restores nothing, so it
 * must not churn the engine or journal a dataset-reset event.
 *
 * Multi-statement strings are classified by their FIRST statement, and
 * the result is treated as "dirty" on ANY mutation attempt — even an
 * errored one — because SQLite's exec applies earlier statements of a
 * script before failing on a later one. The safe direction is false
 * negatives on writes (Reset still works), never false positives on
 * reads (Reset wrongly skipped).
 */
const READ_ONLY_LEAD_KEYWORDS = new Set(["select", "explain", "values"]);
const READ_ONLY_WITH_KEYWORDS = new Set(["select", "values"]);

function skipTrivia(sql: string, start: number): number {
  let i = start;
  const n = sql.length;
  for (;;) {
    while (i < n && /\s/.test(sql.charAt(i))) i++;
    if (sql.startsWith("--", i)) {
      while (i < n && sql.charAt(i) !== "\n") i++;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    return i;
  }
}

function readWord(sql: string, start: number): { word: string; end: number } | null {
  const match = /^[a-zA-Z_][a-zA-Z0-9_$]*/.exec(sql.slice(start));
  if (!match) return null;
  return { word: match[0], end: start + match[0].length };
}

function skipQuoted(sql: string, start: number): number {
  const open = sql.charAt(start);
  const close = open === "[" ? "]" : open;
  let i = start + 1;
  const n = sql.length;
  while (i < n) {
    if (sql.charAt(i) === close) {
      if (close !== "]" && sql.charAt(i + 1) === close) {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }
  return n;
}

function skipParens(sql: string, start: number): number {
  let depth = 0;
  let i = start;
  const n = sql.length;
  while (i < n) {
    i = skipTrivia(sql, i);
    if (i >= n) break;
    const ch = sql.charAt(i);
    if (ch === "'" || ch === '"' || ch === "`" || ch === "[") {
      i = skipQuoted(sql, i);
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  return n;
}

function withStatementKeyword(sql: string, start: number): string {
  const n = sql.length;
  let i = skipTrivia(sql, start);
  const recursive = readWord(sql, i);
  if (recursive?.word.toLowerCase() === "recursive") i = skipTrivia(sql, recursive.end);
  for (;;) {
    if (i >= n) return "";
    const ch = sql.charAt(i);
    if (ch === '"' || ch === "[" || ch === "`" || ch === "'") {
      i = skipQuoted(sql, i);
    } else {
      const name = readWord(sql, i);
      if (!name) return "";
      i = name.end;
    }
    i = skipTrivia(sql, i);
    if (sql.charAt(i) === "(") i = skipParens(sql, i);
    i = skipTrivia(sql, i);
    const asWord = readWord(sql, i);
    if (asWord?.word.toLowerCase() === "as") i = skipTrivia(sql, asWord.end);
    const notWord = readWord(sql, i);
    if (notWord?.word.toLowerCase() === "not") i = skipTrivia(sql, notWord.end);
    const materialized = readWord(sql, i);
    if (materialized?.word.toLowerCase() === "materialized") {
      i = skipTrivia(sql, materialized.end);
    }
    if (sql.charAt(i) !== "(") return "";
    i = skipParens(sql, i);
    i = skipTrivia(sql, i);
    if (sql.charAt(i) === ",") {
      i = skipTrivia(sql, i + 1);
      continue;
    }
    break;
  }
  return readWord(sql, i)?.word.toLowerCase() ?? "";
}

export function mutatesData(sql: string): boolean {
  const first = readWord(sql, skipTrivia(sql, 0));
  if (!first) return false;
  const word = first.word.toLowerCase();
  if (word === "with") {
    return !READ_ONLY_WITH_KEYWORDS.has(withStatementKeyword(sql, first.end));
  }
  return !READ_ONLY_LEAD_KEYWORDS.has(word);
}

/**
 * App orchestration: editor submit → engine run → UI render.
 * Deliberately engine-agnostic and DOM-free so FakeEngine-backed unit
 * tests cover it without WASM (LEARN-201 acceptance criteria).
 */
export class Bench {
  constructor(
    private readonly engine: Engine,
    private readonly ui: BenchUi,
  ) {}

  /** True when a run since the last seed MAY have changed data. Set on
      any mutation attempt through submit() — even an errored one, since
      exec applies earlier statements of a script before failing — and
      cleared by markSeeded(). Reset consults this so a no-op restore
      doesn't churn the engine or journal a meaningless history entry. */
  get dirtySinceSeed(): boolean {
    return this.dirty;
  }

  /** Record that the database was just re-seeded (engine.load). */
  markSeeded(): void {
    this.setDirty(false);
  }

  onDirtyChange(listener: (dirty: boolean) => void): void {
    this.dirtyListeners.push(listener);
  }

  private dirty = false;
  private readonly dirtyListeners: Array<(dirty: boolean) => void> = [];

  private setDirty(dirty: boolean): void {
    if (this.dirty === dirty) return;
    this.dirty = dirty;
    for (const listener of this.dirtyListeners) listener(dirty);
  }

  /** The problem the current slot grades, when one is set (LEARN-236).
      The orchestrator knows nothing about lists, progression, or the
      host: it grades whatever attempt is submitted against this test
      and hands the verdict to the UI. Navigation is the caller's job. */
  private problem: Problem | null = null;
  private lastVerdict: StepVerdict | undefined;

  setProblem(problem: Problem | null): void {
    this.problem = problem;
    // A swapped slot must not carry the previous problem's verdict.
    this.lastVerdict = undefined;
    this.ui.showVerdict?.(undefined);
  }

  get currentProblem(): Problem | null {
    return this.problem;
  }

  /** Drop the last Check's verdict so later Runs do not revive it as stale. */
  clearVerdict(): void {
    this.lastVerdict = undefined;
    this.ui.showVerdict?.(undefined);
  }

  /**
   * Submit the current query. Blank queries are a no-op (returns
   * undefined). Unexpected engine failures (crashed worker etc.) reject —
   * they are infrastructure errors, not learner-visible SQL errors.
   *
   * Run is exploration only: it never passes the problem test to the
   * engine, never grades, and keeps any verdict left by an earlier Check
   * visible but marked stale.
   */
  async submit(sql: string): Promise<Outcome | undefined> {
    const query = sql.trim();
    if (!query) return undefined;

    // Any mutation attempt dirties the data, outcome aside: a failed
    // multi-statement script may still have applied its early statements.
    if (mutatesData(query)) this.setDirty(true);

    this.ui.setRunning(true, "run");
    try {
      const outcome = await this.engine.run(query);
      this.ui.showOutcome(outcome);
      this.ui.showVerdict?.(
        this.lastVerdict ? { ...this.lastVerdict, stale: true } : undefined,
      );
      return outcome;
    } finally {
      this.ui.setRunning(false);
    }
  }

  /**
   * Check the current query against the original seed data. Blank queries
   * are a no-op. The engine runs a throwaway database, so Check never
   * dirties the learner's copy; a loaded problem is graded from that run
   * and the verdict notes when the learner's copy has diverged.
   */
  async check(sql: string): Promise<CheckResult | undefined> {
    const query = sql.trim();
    if (!query) return undefined;

    const loadedProblem = this.problem;
    const dirty = this.dirty;
    this.ui.setRunning(true, "check");
    try {
      const outcome = await this.engine.check(
        query,
        loadedProblem ? { expect: loadedProblem.test } : undefined,
      );
      this.ui.showOutcome(outcome);
      if (!loadedProblem) {
        this.lastVerdict = undefined;
        this.ui.showVerdict?.(undefined);
        return { outcome };
      }
      const { verdict } = gradeProblem(loadedProblem, outcome);
      const shown = dirty ? { ...verdict, note: DIRTY_CHECK_NOTE } : verdict;
      this.lastVerdict = shown;
      this.ui.showVerdict?.(shown);
      return { outcome, verdict: shown };
    } finally {
      this.ui.setRunning(false);
    }
  }
}
