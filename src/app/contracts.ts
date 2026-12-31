import type { Outcome } from "../bench-kit/engine";
import type { WorkbenchEvent } from "../bench-kit/journal";
import type { Problem, StepVerdict } from "../bench-kit/problem";
import type { Theme } from "../bench-kit/theme";

export interface MountOptions {
  /** "card" hides all chrome for embedded drill use (LEARN-205). */
  mode?: string;
  /** Explicit theme override; omit to follow the host (then the OS). */
  theme?: Theme;
  /** Storage namespace: two benches on one page get separate journals
      and imported tables. Defaults to the standalone namespace. */
  namespace?: string;
  /** Dataset reference to load instead of the built-in demo dataset: a bare
   *  slug resolves to `fixtures/<id>.json` relative to the app root, while a
   *  root-relative path or absolute URL is fetched verbatim — the host owns
   *  storage and serving (pharos: its workspace datasets API). */
  dataset?: string;
  /** Boot-time editor prefill ("starter query"). Wins over the dataset-
      derived and demo defaults; set once at connect — post-connect control
      is run(). Prefilling is not an action: nothing is journaled, and an
      invalid query surfaces through the learner's own run. */
  sql?: string;
  /** Problem slot (LEARN-236): graded practice without any LeetCode
      chrome — one element is one problem; navigation belongs to the
      host/agent via the handle's setProblem(). `test` is JSON rows the
      learner's attempt is compared against; an unparsable test is a boot
      error naming the attribute. `prompt` (element child text) shows
      above the editor; `title` names journal events; `concept` is a
      free grouping string the host defines. */
  prompt?: string;
  title?: string;
  concept?: string;
  test?: string;
  /** Take keyboard focus after boot (mirrors the HTML autofocus
      attribute). Off by default: a bench embedded mid-page must not grab
      the host's keyboard — the host opts in when the bench is the task,
      e.g. a card drill in its own iframe. */
  autofocus?: boolean;
  /** Called for every journaled event (query runs, resets, imports). */
  onEvent?: (event: WorkbenchEvent) => void;
  /** Called when the bench's table count changes (empty ↔ populated). */
  onStateChange?: (state: { tableCount: number }) => void;
}

export interface WorkbenchRunOptions {
  /** Attribution for the journal (LEARN-236). Default "learner";
      "agent" marks author pre-flight / verify runs. */
  actor?: "learner" | "agent";
}

export interface WorkbenchHandle {
  /** Run SQL as if typed into the editor; exploration only — never grades
      and journals only the query event. Returns undefined only for a blank
      query. Engine failures reject with the same "engine restarted: <reason>"
      or "engine failed: <reason>" error runGraded() uses; a learner Stop
      rejects with "Query stopped". runOpts.actor attributes the run in the
      journal. */
  run(sql: string, runOpts?: WorkbenchRunOptions): Promise<Outcome | undefined>;
  /** Swap the problem slot (agent-driven navigation, LEARN-236): new
      prompt, starter prefill, cleared verdict. Not journaled — like the
      sql prefill, presenting a problem is not an attempt. Pass null to
      return to the plain query runner. */
  setProblem(problem: Problem | null): void;
  /** The problem currently loaded on the slot, or null (LEARN-236).
      The relay glue re-grades agent runs against it for PASS/FAIL. */
  problem(): Problem | null;
  /** Check answer and, when a problem is loaded, grade it in one call
      (LEARN-236): runs against the original seed data, journaled with the
      given actor, returns the outcome verbatim plus the step verdict
      (undefined without a problem). */
  runGraded(sql: string, runOpts?: WorkbenchRunOptions): Promise<{ outcome: Outcome; verdict?: StepVerdict }>;
  /** Restore the current dataset's seed data. */
  reset(): Promise<void>;
  /** Swap to a different dataset without a page reload: fetch by fixture
      slug (or a host-owned URL ref, as `dataset` accepts), re-seed, refresh
      the schema, and reset the editor to a starter query over the new first
      table. The problem slot is cleared — a graded step only means something
      against the schema it was written for. Resolves to the fixture id that
      ended up loaded; rejects with `FixtureError` (plain-language message) if
      the ref does not resolve, leaving the current dataset untouched. */
  setDataset(ref: string): Promise<string>;
  /** Replace the current dataset with an empty database: saved CSV imports
   *  replay and journal events stay; the problem slot clears. */
  clearDataset(): Promise<void>;
  /** The whole session journal as Markdown. */
  exportMarkdown(): Promise<string>;
  /** All journaled events, newest first — same shapes the
      `workbench-event` CustomEvent carries as `detail`. */
  events(): Promise<WorkbenchEvent[]>;
  /** Apply a theme now ('light' | 'dark'); overrides host-following. */
  setTheme(theme: Theme): void;
  followHost(): void;
  /** Current number of tables in the database. */
  tableCount: number;
  /** Tear down listeners and the engine worker. */
  dispose(): void;
}
