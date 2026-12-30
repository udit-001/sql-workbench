/// <reference lib="webworker" />
import {
  buildImportScript,
  parseCsv,
  type CsvAnalysis,
  type CsvParseOptions,
  type ParsedCsv,
} from "./csv";

type WorkerRequest =
  | { id: number; op: "analyze"; text: string; options: CsvParseOptions }
  | {
      id: number;
      op: "build";
      tableName: string;
      text: string;
      options: CsvParseOptions;
      replace: boolean;
    };

type Reply =
  | { id: number; kind: "progress"; percent: number }
  | { id: number; kind: "result"; result: unknown }
  | { id: number; kind: "error"; message: string };

type CacheEntry = { text: string; options: CsvParseOptions; parsed: ParsedCsv };

let cache: CacheEntry | null = null;

function parseFor(
  text: string,
  options: CsvParseOptions,
  onProgress: (fraction: number) => void,
): ParsedCsv {
  if (
    cache !== null &&
    cache.text === text &&
    cache.options.delimiter === options.delimiter &&
    cache.options.hasHeader === options.hasHeader
  ) {
    return cache.parsed;
  }
  cache = null;
  return parseCsv(text, options, onProgress);
}

function progressReporter(id: number): (fraction: number) => void {
  let last = -1;
  return (fraction) => {
    const percent = Math.round(fraction * 100);
    if (percent === last) return;
    last = percent;
    self.postMessage({ id, kind: "progress", percent });
  };
}

function handle(request: WorkerRequest): void {
  try {
    const report = progressReporter(request.id);
    if (request.op === "analyze") {
      report(0);
      const parsed = parseFor(request.text, request.options, (fraction) =>
        report(fraction * 0.99),
      );
      cache = { text: request.text, options: request.options, parsed };
      report(1);
      const result: CsvAnalysis = {
        columns: parsed.columns,
        rowCount: parsed.rows.length,
        previewRows: parsed.rows.slice(0, 5),
      };
      self.postMessage({ id: request.id, kind: "result", result });
      return;
    }

    report(0);
    const parsed = parseFor(request.text, request.options, (fraction) => report(fraction * 0.5));
    const script = buildImportScript(request.tableName, parsed, { replace: request.replace });
    cache = null;
    report(1);
    self.postMessage({ id: request.id, kind: "result", result: script });
  } catch (err) {
    self.postMessage({
      id: request.id,
      kind: "error",
      message: (err as Error)?.message ?? String(err),
    });
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  handle(event.data);
};
