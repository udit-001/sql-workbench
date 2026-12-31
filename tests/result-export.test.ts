import { describe, expect, it } from "vitest";
import type { QueryOutcome } from "../src/bench-kit/engine";
import {
  RESULT_FORMATS,
  exportResult,
  type ExportFormatId,
} from "../src/bench-kit/result-export";

function outcome(partial: Partial<QueryOutcome> = {}): QueryOutcome {
  return {
    kind: "ok",
    columns: ["id", "name"],
    rows: [
      [1, "Ada"],
      [2, "Grace"],
    ],
    rowCount: 2,
    truncated: false,
    ms: 1,
    ...partial,
  };
}

describe("result export registry", () => {
  it("declares label, extension, and MIME type for each supported format", () => {
    expect(RESULT_FORMATS).toEqual([
      { id: "csv", label: "CSV", extension: "csv", mime: "text/csv" },
      { id: "markdown", label: "Markdown", extension: "md", mime: "text/markdown" },
      { id: "tsv", label: "TSV", extension: "tsv", mime: "text/tab-separated-values" },
      { id: "json", label: "JSON", extension: "json", mime: "application/json" },
    ]);
  });
});

describe("exportResult", () => {
  it("serializes the same table as CSV, TSV, Markdown, and JSON", () => {
    const table = outcome();

    const csv = exportResult(table, "csv");
    expect(csv).toEqual({ text: "id,name\n1,Ada\n2,Grace\n", filename: "result.csv", mime: "text/csv" });

    const tsv = exportResult(table, "tsv");
    expect(tsv).toEqual({
      text: "id\tname\n1\tAda\n2\tGrace\n",
      filename: "result.tsv",
      mime: "text/tab-separated-values",
    });

    const markdown = exportResult(table, "markdown");
    expect(markdown.text).toBe(
      "| id | name |\n| --- | --- |\n| 1 | Ada |\n| 2 | Grace |\n",
    );
    expect(markdown.filename).toBe("result.md");
    expect(markdown.mime).toBe("text/markdown");

    const json = exportResult(table, "json");
    expect(json.filename).toBe("result.json");
    expect(json.mime).toBe("application/json");
    expect(json.text.endsWith("\n")).toBe(true);
    expect(json.text.startsWith('{\n  "columns": [')).toBe(true);
    expect(JSON.parse(json.text)).toEqual({
      columns: ["id", "name"],
      rowCount: 2,
      truncated: false,
      rows: [
        [1, "Ada"],
        [2, "Grace"],
      ],
    });
  });

  it("quotes CSV fields containing commas, quotes, and newlines per RFC4180", () => {
    const text = exportResult(
      outcome({
        columns: ["a,b", "c"],
        rows: [
          ["x,y", 'say "hi"'],
          ["line1\nline2", "cr\r\nlf"],
        ],
        rowCount: 2,
      }),
      "csv",
    ).text;

    expect(text).toBe(
      '"a,b",c\n' +
        '"x,y","say ""hi"""\n' +
        '"line1\nline2","cr\r\nlf"\n',
    );
  });

  it("renders null distinctly from empty text", () => {
    const table = outcome({
      columns: ["n", "s"],
      rows: [
        [null, ""],
        ["", null],
      ],
      rowCount: 2,
    });

    expect(exportResult(table, "csv").text).toBe("n,s\n,\n,\n");
    expect(exportResult(table, "tsv").text).toBe("n\ts\n\t\n\t\n");
    expect(exportResult(table, "markdown").text).toBe(
      "| n | s |\n| --- | --- |\n| NULL |  |\n|  | NULL |\n",
    );
    expect(JSON.parse(exportResult(table, "json").text).rows).toEqual([
      [null, ""],
      ["", null],
    ]);
  });

  it("renders blobs and bigints without losing precision", () => {
    const table = outcome({
      columns: ["blob", "big"],
      rows: [[new Uint8Array([1, 2, 3]), 9007199254740993n]],
      rowCount: 1,
    });

    expect(exportResult(table, "csv").text).toBe(
      "blob,big\n<blob 3 bytes>,9007199254740993\n",
    );
    const json = JSON.parse(exportResult(table, "json").text);
    expect(json.rows).toEqual([["<blob 3 bytes>", "9007199254740993"]]);
  });

  it("escapes pipes and newlines in Markdown cells", () => {
    const table = outcome({
      columns: ["a|b"],
      rows: [["x|y\nz"]],
      rowCount: 1,
    });

    expect(exportResult(table, "markdown").text).toBe(
      "| a\\|b |\n| --- |\n| x\\|y<br>z |\n",
    );
  });

  it("adds a truncation note to Markdown and keeps rows aligned to columns in JSON", () => {
    const table = outcome({
      columns: ["id", "id"],
      rows: [
        [1, 2],
        [3, 4],
      ],
      rowCount: 1200,
      truncated: true,
    });

    const markdown = exportResult(table, "markdown");
    expect(markdown.text).toBe(
      "| id | id |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n\n_Showing first 2 of 1,200 rows._\n",
    );

    const json = exportResult(table, "json");
    expect(JSON.parse(json.text)).toEqual({
      columns: ["id", "id"],
      rowCount: 1200,
      truncated: true,
      rows: [
        [1, 2],
        [3, 4],
      ],
    });
  });

  it("renders header-only output when the query returns zero rows", () => {
    const table = outcome({ columns: ["id", "name"], rows: [], rowCount: 0 });

    expect(exportResult(table, "csv").text).toBe("id,name\n");
    expect(exportResult(table, "tsv").text).toBe("id\tname\n");
    expect(exportResult(table, "markdown").text).toBe("| id | name |\n| --- | --- |\n");
    expect(JSON.parse(exportResult(table, "json").text)).toEqual({
      columns: ["id", "name"],
      rowCount: 0,
      truncated: false,
      rows: [],
    });
  });

  it("names truncated files with plain digit row counts", () => {
    const table = outcome({
      rows: [[1, "Ada"]],
      rowCount: 1200,
      truncated: true,
    });

    const expected: Record<ExportFormatId, string> = {
      csv: "result-first-1-of-1200.csv",
      markdown: "result-first-1-of-1200.md",
      tsv: "result-first-1-of-1200.tsv",
      json: "result-first-1-of-1200.json",
    };
    for (const entry of RESULT_FORMATS) {
      expect(exportResult(table, entry.id).filename).toBe(expected[entry.id]);
    }
  });
});
