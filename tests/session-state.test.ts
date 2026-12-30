import { describe, expect, it, vi } from "vitest";
import { createSessionState } from "../src/app/session-state";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("session state", () => {
  it("serializes data changes one at a time and continues after a rejection", async () => {
    const gate = deferred();
    const log: string[] = [];
    const state = createSessionState({ setStatus: vi.fn(), notice: () => "" });

    const first = state.serializeDataChange(async () => {
      log.push("start-1");
      await gate.promise;
      log.push("end-1");
      throw new Error("failed");
    });
    const second = state.serializeDataChange(async () => {
      log.push("start-2");
      return "done";
    });

    await Promise.resolve();
    expect(log).toEqual(["start-1"]);
    gate.resolve();
    await expect(first).rejects.toThrow("failed");
    await expect(second).resolves.toBe("done");
    expect(log).toEqual(["start-1", "end-1", "start-2"]);
  });

  it("joins the import-restore notice only into seed statuses", () => {
    const statuses: string[] = [];
    let notice = "Could not restore: orders — see console";
    const state = createSessionState({
      setStatus: (message) => statuses.push(message),
      notice: () => notice,
    });

    state.setStatusWithNotice("Sample data restored");
    state.setStatus("Removed orders");
    notice = "";
    state.setStatusWithNotice("Sample dataset loaded");

    expect(statuses).toEqual([
      "Sample data restored. Could not restore: orders — see console",
      "Removed orders",
      "Sample dataset loaded",
    ]);
  });

  it("owns the dataset state", async () => {
    const state = createSessionState({ setStatus: vi.fn(), notice: () => "" });
    expect(state.dataset.current.id).toBe("empty");

    const loader = { load: vi.fn(async () => {}) };
    await state.dataset.load(loader, {
      id: "demo",
      title: "Demo",
      seedStatements: ["CREATE TABLE t(x);"],
    });
    expect(state.dataset.current.id).toBe("demo");
    expect(loader.load).toHaveBeenCalledWith(["CREATE TABLE t(x);"]);
  });
});
