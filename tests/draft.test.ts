import { afterEach, describe, expect, it, vi } from "vitest";
import type { KvBackend } from "../src/bench-kit/idb-kv";
import { draftFromKv } from "../src/bench-kit/draft";

function memoryKv(): KvBackend & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    async get<T>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async put(key, value) {
      map.set(key, value);
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

function delayedKv(): KvBackend & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    async get<T>(key: string): Promise<T | undefined> {
      await Promise.resolve();
      return map.get(key) as T | undefined;
    },
    async put(key, value) {
      await Promise.resolve();
      map.set(key, value);
    },
    async delete(key) {
      await Promise.resolve();
      map.delete(key);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("draft store", () => {
  it("restores a draft saved against the same baseline in a later visit", async () => {
    const kv = memoryKv();
    await draftFromKv(kv).save({ sql: "SELECT 2", baseline: "SELECT 1" });

    expect(await draftFromKv(kv).load("SELECT 1")).toBe("SELECT 2");
  });

  it("drops a saved draft whose baseline no longer matches", async () => {
    const kv = memoryKv();
    const store = draftFromKv(kv);
    await store.save({ sql: "SELECT 2", baseline: "SELECT 1" });

    expect(await store.load("SELECT * FROM books")).toBeUndefined();
    expect(kv.map.size).toBe(0);
  });

  it("drops unreadable stored records instead of restoring them", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const kv = memoryKv();
    kv.map.set("editor-draft", { sql: 42, baseline: "SELECT 1" });

    expect(await draftFromKv(kv).load("SELECT 1")).toBeUndefined();
    expect(kv.map.size).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("clears the record when the saved text equals its baseline", async () => {
    const kv = memoryKv();
    const store = draftFromKv(kv);
    await store.save({ sql: "SELECT 2", baseline: "SELECT 1" });
    await store.save({ sql: "SELECT 1", baseline: "SELECT 1" });

    expect(kv.map.size).toBe(0);
    expect(await store.load("SELECT 1")).toBeUndefined();
  });

  it("clears any saved draft on request", async () => {
    const kv = memoryKv();
    const store = draftFromKv(kv);
    await store.save({ sql: "SELECT 2", baseline: "SELECT 1" });
    await store.clear();

    expect(await store.load("SELECT 1")).toBeUndefined();
  });

  it("keeps the last write when saves and clears race", async () => {
    const kv = delayedKv();
    const store = draftFromKv(kv);
    await Promise.all([
      store.save({ sql: "SELECT 2", baseline: "SELECT 1" }),
      store.save({ sql: "SELECT 3", baseline: "SELECT 1" }),
    ]);
    expect(await store.load("SELECT 1")).toBe("SELECT 3");

    await Promise.all([store.save({ sql: "SELECT 4", baseline: "SELECT 1" }), store.clear()]);
    expect(await store.load("SELECT 1")).toBeUndefined();
  });

  it("degrades to no draft when storage fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: KvBackend = {
      async get() {
        throw new Error("boom");
      },
      async put() {
        throw new Error("boom");
      },
      async delete() {
        throw new Error("boom");
      },
    };
    const store = draftFromKv(broken);

    expect(await store.load("SELECT 1")).toBeUndefined();
    await expect(store.save({ sql: "SELECT 2", baseline: "SELECT 1" })).resolves.toBeUndefined();
    await expect(store.clear()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
