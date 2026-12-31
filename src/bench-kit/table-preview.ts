import type { Engine, Outcome } from "./engine";
import { quoteIdent } from "./schema";

export const TABLE_PREVIEW_LIMIT = 100;

export function loadTablePreview(engine: Engine, table: string): Promise<Outcome> {
  return engine.run(`SELECT * FROM ${quoteIdent(table)} LIMIT ${TABLE_PREVIEW_LIMIT}`);
}
