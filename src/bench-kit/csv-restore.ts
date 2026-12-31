import type { CsvWorkerPort } from "./csv-worker";
import type { ImportedTable } from "./csv-store";
import type { Engine } from "./engine";
import { lastResult } from "./run-outcome";

export async function hasImportNameConflict(engine: Engine, name: string): Promise<boolean> {
  const outcome = await engine.run(
    `SELECT 1 FROM main.sqlite_schema WHERE name = '${name.replace(/'/g, "''")}' COLLATE NOCASE
     AND type IN ('table', 'view', 'index') LIMIT 1`,
  );
  if (outcome.kind === "error") throw new Error(outcome.message);
  return (lastResult(outcome)?.rows.length ?? 0) > 0;
}

export async function restoreCsvImports(
  engine: Engine,
  saved: ImportedTable[],
  csv: Pick<CsvWorkerPort, "buildScript">,
) {
  const restored = new Map<string, ImportedTable>();
  const conflicts: string[] = [];
  const failures: { name: string; message: string }[] = [];
  for (const table of saved) {
    if (await hasImportNameConflict(engine, table.name)) {
      conflicts.push(table.name);
      continue;
    }
    const script = await csv.buildScript(
      table.name,
      table.csvText,
      { delimiter: table.delimiter, hasHeader: table.hasHeader },
      false,
    );
    const outcome = await engine.run(script);
    if (outcome.kind === "error") failures.push({ name: table.name, message: outcome.message });
    else restored.set(table.name, table);
  }
  return { restored, conflicts, failures };
}
