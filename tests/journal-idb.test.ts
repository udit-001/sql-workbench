import { describe, expect, it } from "vitest";
import type { KvBackend } from "../src/bench-kit/idb-kv";
import { journalFromKv } from "../src/bench-kit/journal-idb";
import type { QueryEvent } from "../src/bench-kit/journal";

function event(id: string, ts: number): QueryEvent {
  return { id, type: "query", ts, fixture: "books", sql: "SELECT 1", mode: "run", ok: true, rows: 1, ms: 1 };
}

/** get/put yield first so unserialized appends would interleave. */
function delayedKv(): KvBackend {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      await Promise.resolve();
      return map.get(key) as T | undefined;
    },
    async put(key, value) {
      await Promise.resolve();
      map.set(key, value);
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

describe("journalFromKv", () => {
  it("keeps every event when appends run concurrently", async () => {
    const journal = journalFromKv(delayedKv());
    await Promise.all([
      journal.append(event("learner-run", 1000)),
      journal.append(event("agent-run", 2000)),
      journal.append(event("learner-check", 3000)),
    ]);

    const ids = (await journal.list()).map((e) => e.id);
    expect(ids).toEqual(["learner-check", "agent-run", "learner-run"]);
  });

  it("still dedupes by id under concurrent appends", async () => {
    const journal = journalFromKv(delayedKv());
    await Promise.all([journal.append(event("same", 1000)), journal.append(event("same", 2000))]);

    expect((await journal.list()).map((e) => e.id)).toEqual(["same"]);
  });

  it("list waits behind an in-flight append", async () => {
    const journal = journalFromKv(delayedKv());
    const append = journal.append(event("late", 1000));
    expect((await journal.list()).map((e) => e.id)).toEqual(["late"]);
    await append;
  });
});
