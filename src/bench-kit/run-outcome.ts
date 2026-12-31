import type { Outcome, StatementSuccess } from "./engine";

export function lastResult(outcome: Outcome): StatementSuccess | undefined {
  for (let i = outcome.statements.length - 1; i >= 0; i--) {
    const statement = outcome.statements[i];
    if (statement?.kind === "ok" && statement.columns.length > 0) return statement;
  }
  return undefined;
}
