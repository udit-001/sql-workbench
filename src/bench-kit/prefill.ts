export function starterQuery(table: string | undefined): string {
  return table ? `SELECT *\nFROM ${table}\nLIMIT 10;` : "";
}

export function resolveBootPrefill(
  sql: string | undefined,
  firstTable: string | undefined,
): string {
  return sql || starterQuery(firstTable);
}

export function resetDatasetEditor(
  editor: { value: string },
  clearProblem: () => void,
  firstTable: string | undefined,
): void {
  clearProblem();
  editor.value = starterQuery(firstTable);
}
