import { buildImportScript, parseCsv } from "./csv";
import type { ImportedTable } from "./csv-store";
import type { Engine } from "./engine";

export async function hasImportNameConflict(engine: Engine, name: string): Promise<boolean> {
  const outcome = await engine.run(
    `SELECT 1 FROM main.sqlite_schema WHERE name = '${name.replace(/'/g, "''")}' COLLATE NOCASE
     AND type IN ('table', 'view', 'index') LIMIT 1`,
  );
  if (outcome.kind === "error") throw new Error(outcome.message);
  return outcome.rows.length > 0;
}

export async function restoreCsvImports(engine: Engine, saved: ImportedTable[]) {
  const restored = new Map<string, ImportedTable>();
  const conflicts: string[] = [];
  const failures: { name: string; message: string }[] = [];
  for (const table of saved) {
    if (await hasImportNameConflict(engine, table.name)) {
      conflicts.push(table.name);
      continue;
    }
    const outcome = await engine.run(
      buildImportScript(
        table.name,
        parseCsv(table.csvText, {
          delimiter: table.delimiter,
          hasHeader: table.hasHeader,
        }),
        { replace: false },
      ),
    );
    if (outcome.kind === "error") failures.push({ name: table.name, message: outcome.message });
    else restored.set(table.name, table);
  }
  return { restored, conflicts, failures };
}
