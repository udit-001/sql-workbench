import { afterEach, describe, expect, it, vi } from "vitest";

interface FakeRequest {
  result?: unknown;
  onupgradeneeded?: (() => void) | null;
  onsuccess?: (() => void) | null;
}

function installFakeIndexedDb() {
  const databases = new Map<string, Map<string, Map<string, unknown>>>();
  const opened: string[] = [];
  const storedKeys: string[] = [];

  function makeDb(name: string) {
    const stores = databases.get(name)!;
    const db = {
      objectStoreNames: { contains: (store: string) => stores.has(store) },
      createObjectStore: (store: string) => {
        if (!stores.has(store)) stores.set(store, new Map());
        return {};
      },
      transaction: (store: string) => {
        const map = stores.get(store)!;
        const request = (key: string): FakeRequest => {
          storedKeys.push(key);
          const req: FakeRequest = {};
          queueMicrotask(() => {
            req.result = map.get(key);
            req.onsuccess?.();
          });
          return req;
        };
        const objectStore = {
          get: (key: string) => request(key),
          put: (value: unknown, key: string) => {
            storedKeys.push(key);
            map.set(key, value);
            return {};
          },
          delete: (key: string) => {
            storedKeys.push(key);
            map.delete(key);
            return {};
          },
        };
        const transaction: {
          oncomplete: (() => void) | null;
          onerror: (() => void) | null;
          onabort: (() => void) | null;
          objectStore: () => typeof objectStore;
        } = { oncomplete: null, onerror: null, onabort: null, objectStore: () => objectStore };
        queueMicrotask(() => transaction.oncomplete?.());
        return transaction;
      },
    };
    return db;
  }

  const indexedDB = {
    open(name: string) {
      opened.push(name);
      const req: FakeRequest = {};
      queueMicrotask(() => {
        const fresh = !databases.has(name);
        if (fresh) databases.set(name, new Map());
        req.result = makeDb(name);
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };

  return { indexedDB, opened, storedKeys };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("IndexedDB naming", () => {
  it("prefixes the database and every key with sqlwb:", async () => {
    const fake = installFakeIndexedDb();
    vi.stubGlobal("indexedDB", fake.indexedDB);

    const { openJournal } = await import("../src/bench-kit/journal-idb");
    const { saveImportedTables } = await import("../src/bench-kit/csv-store");
    const { openDraftStore } = await import("../src/bench-kit/draft");

    const journal = await openJournal("lesson-3");
    await journal.append({
      id: "e1",
      type: "query",
      ts: 1,
      fixture: "books",
      sql: "SELECT 1",
      mode: "run",
      ok: true,
      rows: 1,
      ms: 1,
    });
    await saveImportedTables(
      "demo",
      [
        {
          name: "t",
          filename: "t.csv",
          csvText: "a\n1",
          delimiter: ",",
          hasHeader: true,
          rows: 1,
          importedAt: 1,
        },
      ],
      "lesson-3",
    );

    const drafts = await openDraftStore("lesson-3");
    await drafts.save({ sql: "SELECT 2", baseline: "SELECT 1" });

    expect(fake.opened).toContain("sqlwb:lesson-3");
    expect(fake.storedKeys).toContain("sqlwb:journal-events");
    expect(fake.storedKeys).toContain("sqlwb:csv-tables");
    expect(fake.storedKeys).toContain("sqlwb:editor-draft");
    expect(fake.storedKeys.every((key) => key.startsWith("sqlwb:"))).toBe(true);
  });

  it("prefixes the default namespace database too and round-trips values", async () => {
    const fake = installFakeIndexedDb();
    vi.stubGlobal("indexedDB", fake.indexedDB);

    const { openKv } = await import("../src/bench-kit/idb-kv");
    const kv = await openKv();
    await kv.put("probe", { ok: true });

    expect(fake.opened).toContain("sqlwb:sql-workbench");
    expect(fake.storedKeys).toContain("sqlwb:probe");
    expect(await kv.get("probe")).toEqual({ ok: true });
  });
});
