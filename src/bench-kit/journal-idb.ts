import { JOURNAL_MAX_EVENTS, dedupeAndTrim, MemoryJournal, type Journal, type WorkbenchEvent } from "./journal";
import { openKv, type KvBackend } from "./idb-kv";

/**
 * Browser journal storage (LEARN-197/203): append-only event log in
 * IndexedDB. All events live in one record so every append runs through
 * the same dedupe-and-trim rule the tests cover — atomic and simple at
 * teaching scale. Falls back to MemoryJournal when IndexedDB is
 * unavailable: the session still journals, it just doesn't persist.
 */

const KEY = "journal-events";

/**
 * Journal backed by one key-value store. Appends are read-modify-write, so
 * they serialize through one promise chain per journal; `list()` waits
 * behind pending appends too.
 */
export function journalFromKv(kv: KvBackend): Journal {
  let tail: Promise<unknown> = Promise.resolve();
  function serialize<T>(step: () => Promise<T>): Promise<T> {
    const next = tail.then(step);
    tail = next.catch(() => undefined);
    return next;
  }

  return {
    append(event) {
      return serialize(async () => {
        const existing = (await kv.get<WorkbenchEvent[]>(KEY)) ?? [];
        const next = dedupeAndTrim(existing, event, JOURNAL_MAX_EVENTS);
        if (next !== existing) await kv.put(KEY, next); // duplicate id → no-op
      });
    },
    list() {
      return serialize(async () => [...((await kv.get<WorkbenchEvent[]>(KEY)) ?? [])].reverse());
    },
  };
}

export async function openJournal(namespace?: string): Promise<Journal> {
  try {
    const kv = await openKv(namespace);
    return journalFromKv(kv);
  } catch (err) {
    console.warn("[sql-workbench] journal falling back to memory", err);
    return new MemoryJournal();
  }
}
