import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CsvParseOptions } from "../src/bench-kit/csv";

type Request =
  | { op: "analyze"; text: string; options: CsvParseOptions }
  | {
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

async function startWorker() {
  const postMessage = vi.fn();
  const worker = {
    postMessage,
    onmessage: async (_event: { data: Request & { id: number } }) => {},
  };
  vi.stubGlobal("self", worker);
  await import("../src/bench-kit/csv.worker");
  let nextId = 0;
  return async (request: Request) => {
    const id = ++nextId;
    await worker.onmessage({ data: { id, ...request } });
    const replies = postMessage.mock.calls
      .map(([reply]) => reply as Reply)
      .filter((reply) => reply.id === id);
    const progress = replies.flatMap((r) => (r.kind === "progress" ? [r.percent] : []));
    return { progress, final: replies.at(-1) };
  };
}

const opts: CsvParseOptions = { delimiter: ",", hasHeader: true };

describe("CSV worker", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("analyzes only the summary and first rows, streaming 0..100 progress", async () => {
    const send = await startWorker();
    const text = "id,name\n" + Array.from({ length: 20 }, (_, i) => `${i},Row ${i}`).join("\n");
    const { progress, final } = await send({ op: "analyze", text, options: opts });
    expect(final).toEqual({
      id: 1,
      kind: "result",
      result: {
        columns: ["id", "name"],
        rowCount: 20,
        previewRows: [
          ["0", "Row 0"],
          ["1", "Row 1"],
          ["2", "Row 2"],
          ["3", "Row 3"],
          ["4", "Row 4"],
        ],
      },
    });
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(100);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it("reports parse errors verbatim instead of a result", async () => {
    const send = await startWorker();
    const { final } = await send({
      op: "analyze",
      text: "a,b,c\n1,2\n",
      options: opts,
    });
    expect(final).toMatchObject({ kind: "error", message: expect.stringMatching(/line 2/i) });
  });

  it("builds the import script from the cached parse after analyze", async () => {
    const send = await startWorker();
    const text = "a;b\n1;2\n";
    const semi: CsvParseOptions = { delimiter: ";", hasHeader: true };
    await send({ op: "analyze", text, options: semi });
    const { final } = await send({
      op: "build",
      tableName: "t",
      text,
      options: semi,
      replace: false,
    });
    if (final?.kind !== "result" || typeof final.result !== "string") throw new Error("expected script");
    expect(final.result).toContain('CREATE TABLE "t"');
    expect(final.result).toContain('"a" INT');
    expect(final.result).toContain("INSERT");
    expect(final.result).not.toContain("DROP TABLE");
  });

  it("does not reuse a cached parse for different options", async () => {
    const send = await startWorker();
    const text = "a;b\n1;2\n";
    await send({ op: "analyze", text, options: { delimiter: ",", hasHeader: true } });
    const { final } = await send({
      op: "build",
      tableName: "t",
      text,
      options: { delimiter: ";", hasHeader: true },
      replace: true,
    });
    if (final?.kind !== "result" || typeof final.result !== "string") throw new Error("expected script");
    expect(final.result).toContain('"a" INT');
    expect(final.result).toContain('"b" INT');
  });
});
