import { describe, expect, it, vi } from "vitest";
import { WasmEngine } from "../src/bench-kit/wasm/wasm-engine";
import type { WorkerEndpoint } from "../src/bench-kit/wasm/worker-rpc";

function fakeWorker() {
  const sent: unknown[] = [];
  let onmessage: ((event: MessageEvent) => void) | null = null;
  const terminate = vi.fn();
  const endpoint = {
    postMessage(message: unknown) {
      sent.push(message);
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
  return { endpoint, sent, terminate };
}

describe("WasmEngine stop", () => {
  it("aborts the running query, terminates the worker, and marks the engine dead", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { endpoint, sent, terminate } = fakeWorker();
    const engine = new WasmEngine(endpoint);

    const pending = engine.run("SELECT 1");
    expect(sent).toHaveLength(1);
    engine.stop();

    await expect(pending).rejects.toThrow("the query was stopped");
    expect(terminate).toHaveBeenCalledOnce();
    expect(engine.dead).toBe(true);
    await expect(engine.check("SELECT 2")).rejects.toThrow("the query was stopped");
    vi.restoreAllMocks();
  });
});
