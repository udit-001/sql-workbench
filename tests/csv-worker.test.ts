import { describe, expect, it, vi } from "vitest";
import { CsvCancelledError, CsvWorker } from "../src/bench-kit/csv-worker";
import type { WorkerEndpoint } from "../src/bench-kit/wasm/worker-rpc";

function fakeEndpoint() {
  const sent: Record<string, unknown>[] = [];
  let onmessage: ((event: MessageEvent) => void) | null = null;
  const terminate = vi.fn();
  const endpoint = {
    postMessage(message: unknown) {
      sent.push(message as Record<string, unknown>);
    },
    get onmessage() {
      return onmessage;
    },
    set onmessage(handler) {
      onmessage = handler;
    },
    onerror: null,
    terminate,
  } satisfies WorkerEndpoint & { terminate: () => void };
  return {
    endpoint,
    sent,
    terminate,
    reply(data: { id: number; kind: "progress"; percent: number } | { id: number; kind: "result"; result: unknown } | { id: number; kind: "error"; message: string }) {
      onmessage?.({ data } as MessageEvent);
    },
  };
}

const opts = { delimiter: ",", hasHeader: true };

describe("CsvWorker client", () => {
  it("forwards progress and resolves the analysis result", async () => {
    const fake = fakeEndpoint();
    const worker = new CsvWorker(() => fake.endpoint);
    const seen: number[] = [];
    const pending = worker.analyze("a\n1", opts, (percent) => seen.push(percent));
    expect(fake.sent).toEqual([{ id: 1, op: "analyze", text: "a\n1", options: opts }]);
    fake.reply({ id: 1, kind: "progress", percent: 45 });
    fake.reply({
      id: 1,
      kind: "result",
      result: { columns: ["a"], rowCount: 1, previewRows: [["1"]] },
    });
    expect(await pending).toEqual({ columns: ["a"], rowCount: 1, previewRows: [["1"]] });
    expect(seen).toEqual([45]);
  });

  it("rejects a worker-side error with its message", async () => {
    const fake = fakeEndpoint();
    const worker = new CsvWorker(() => fake.endpoint);
    const pending = worker.buildScript("t", "a\n1", opts, true);
    fake.reply({ id: 1, kind: "error", message: "line 2 has 1 field" });
    await expect(pending).rejects.toThrow("line 2 has 1 field");
  });

  it("cancel rejects the in-flight call, terminates the worker, and respawns on the next call", async () => {
    const first = fakeEndpoint();
    const second = fakeEndpoint();
    let spawned = 0;
    const worker = new CsvWorker(() => [first, second][spawned++]!.endpoint);

    const pending = worker.analyze("a\n1", opts);
    worker.cancel();
    await expect(pending).rejects.toBeInstanceOf(CsvCancelledError);
    expect(first.terminate).toHaveBeenCalledOnce();

    const next = worker.analyze("a\n2", opts);
    expect(spawned).toBe(2);
    expect(second.sent).toHaveLength(1);
    second.reply({ id: 2, kind: "result", result: { columns: ["a"], rowCount: 1, previewRows: [] } });
    await expect(next).resolves.toMatchObject({ columns: ["a"] });
  });

  it("cancel only aborts a pending analyze while a buildScript resolves", async () => {
    const fake = fakeEndpoint();
    const worker = new CsvWorker(() => fake.endpoint);
    const analysis = worker.analyze("a\n1", opts);
    const script = worker.buildScript("t", "a\n1", opts, true);
    worker.cancel();
    await expect(analysis).rejects.toBeInstanceOf(CsvCancelledError);
    expect(fake.terminate).not.toHaveBeenCalled();
    fake.reply({ id: 2, kind: "result", result: "CREATE TABLE \"t\";" });
    await expect(script).resolves.toBe("CREATE TABLE \"t\";");
  });

  it("rejects after dispose", async () => {
    const fake = fakeEndpoint();
    const worker = new CsvWorker(() => fake.endpoint);
    worker.dispose();
    await expect(worker.analyze("a\n1", opts)).rejects.toBeInstanceOf(CsvCancelledError);
    expect(fake.sent).toHaveLength(0);
  });
});
