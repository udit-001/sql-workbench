import type { QueryOutcome, SqlValue } from "./engine";
import { formatCount } from "./format";

/**
 * Results export: pure serializers for the current query result. The
 * registry owns each format's label, extension, MIME type, and encoder.
 */
export type ExportFormatId = keyof typeof FORMATS;

export interface ExportFormat {
  id: ExportFormatId;
  label: string;
  extension: string;
  mime: string;
}

interface FormatSpec {
  label: string;
  extension: string;
  mime: string;
  encode(outcome: QueryOutcome): string;
}

export interface ResultExport {
  text: string;
  filename: string;
  mime: string;
}

type RenderedCell = string | number | null;

function renderCell(value: SqlValue, format: ExportFormatId): RenderedCell {
  if (value === null) {
    if (format === "json") return null;
    if (format === "markdown") return "NULL";
    return "";
  }
  if (value instanceof Uint8Array) return `<blob ${value.length} bytes>`;
  if (typeof value === "bigint") return value.toString();
  return value;
}

function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(outcome: QueryOutcome): string {
  const lines = [outcome.columns.map(csvField).join(",")];
  for (const row of outcome.rows) {
    lines.push(
      row.map((value) => csvField(String(renderCell(value, "csv")))).join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

function tsvField(text: string): string {
  return text.replace(/[\t\r\n]/g, " ");
}

function toTsv(outcome: QueryOutcome): string {
  const lines = [outcome.columns.map(tsvField).join("\t")];
  for (const row of outcome.rows) {
    lines.push(
      row.map((value) => tsvField(String(renderCell(value, "tsv")))).join("\t"),
    );
  }
  return `${lines.join("\n")}\n`;
}

function markdownCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r\n|\r|\n/g, "<br>");
}

function toMarkdown(outcome: QueryOutcome): string {
  const lines = [
    `| ${outcome.columns.map(markdownCell).join(" | ")} |`,
    `| ${outcome.columns.map(() => "---").join(" | ")} |`,
  ];
  for (const row of outcome.rows) {
    const cells = row.map((value) => markdownCell(String(renderCell(value, "markdown"))));
    lines.push(`| ${cells.join(" | ")} |`);
  }
  if (outcome.truncated) {
    lines.push(
      "",
      `_Showing first ${formatCount(outcome.rows.length)} of ${formatCount(outcome.rowCount)} rows._`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function toJson(outcome: QueryOutcome): string {
  const body = {
    columns: outcome.columns,
    rowCount: outcome.rowCount,
    truncated: outcome.truncated,
    rows: outcome.rows.map((row) => row.map((value) => renderCell(value, "json"))),
  };
  return `${JSON.stringify(body, null, 2)}\n`;
}

const FORMATS = {
  csv: { label: "CSV", extension: "csv", mime: "text/csv", encode: toCsv },
  markdown: { label: "Markdown", extension: "md", mime: "text/markdown", encode: toMarkdown },
  tsv: { label: "TSV", extension: "tsv", mime: "text/tab-separated-values", encode: toTsv },
  json: { label: "JSON", extension: "json", mime: "application/json", encode: toJson },
} satisfies Record<string, FormatSpec>;

export const RESULT_FORMATS: readonly ExportFormat[] = (
  Object.keys(FORMATS) as ExportFormatId[]
).map((id) => ({
  id,
  label: FORMATS[id].label,
  extension: FORMATS[id].extension,
  mime: FORMATS[id].mime,
}));

function exportFilename(outcome: QueryOutcome, extension: string): string {
  return outcome.truncated
    ? `result-first-${outcome.rows.length}-of-${outcome.rowCount}.${extension}`
    : `result.${extension}`;
}

export function exportResult(outcome: QueryOutcome, format: ExportFormatId): ResultExport {
  const entry = FORMATS[format];
  return {
    text: entry.encode(outcome),
    filename: exportFilename(outcome, entry.extension),
    mime: entry.mime,
  };
}
