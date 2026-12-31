export interface PendingWork {
  dataChanged: boolean;
  sqlEdited: boolean;
  importedTables: string[];
}

export interface SwitchPrompt {
  title: string;
  message: string;
  confirmLabel: string;
}

const MAX_NAMED_TABLES = 3;

function quotedTables(names: string[]): string {
  const shown = names.slice(0, MAX_NAMED_TABLES).map((name) => `"${name}"`);
  const extra = names.length - shown.length;
  return extra > 0 ? `${shown.join(", ")} and ${extra} more` : shown.join(", ");
}

export function buildSwitchPrompt(target: string, pending: PendingWork): SwitchPrompt | null {
  const { dataChanged, sqlEdited, importedTables } = pending;
  if (!dataChanged && !sqlEdited && importedTables.length === 0) return null;
  const parts: string[] = [];
  if (importedTables.length > 0) {
    const label = importedTables.length === 1 ? "Imported table" : "Imported tables";
    parts.push(`${label} ${quotedTables(importedTables)} will be discarded.`);
  }
  if (dataChanged) parts.push("Table and data changes will be lost.");
  if (sqlEdited) parts.push("The SQL in the editor will be discarded.");
  return {
    title: `Switch to ${target}?`,
    message: parts.join(" "),
    confirmLabel: "Discard and switch",
  };
}
