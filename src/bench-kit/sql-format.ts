/**
 * Tidy SQL: reformat the editor text without running it. Pure wrapper around
 * sql-formatter's SQLite dialect so the UI never touches formatter options.
 */
import { formatDialect, sqlite } from "sql-formatter";

const TIDY_OPTIONS = {
  dialect: sqlite,
  keywordCase: "upper",
  tabWidth: 2,
  linesBetweenQueries: 1,
} as const;

export interface TidyResult {
  /** The formatted SQL (identical to the input when `changed` is false). */
  sql: string;
  /** True when formatting actually rewrote the text. */
  changed: boolean;
}

export function tidySql(sql: string): TidyResult {
  const formatted = formatDialect(sql, TIDY_OPTIONS);
  return { sql: formatted, changed: formatted !== sql };
}

/** Turn a formatter parse failure into a short, actionable status line. */
export function tidyErrorStatus(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const where = /at line (\d+) column (\d+)/.exec(message);
  return where
    ? `Couldn't tidy SQL — check the SQL near line ${where[1]}, column ${where[2]}, then try again.`
    : "Couldn't tidy SQL — check the SQL and try again.";
}
