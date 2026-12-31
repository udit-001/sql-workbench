import { openKv, type KvBackend } from "./idb-kv";

export interface Draft {
  sql: string;
  baseline: string;
}

export interface DraftStore {
  load(baseline: string): Promise<string | undefined>;
  save(draft: Draft): Promise<void>;
  clear(): Promise<void>;
}

const KEY = "editor-draft";

function readRecord(raw: unknown): Draft | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { sql, baseline } = raw as { sql?: unknown; baseline?: unknown };
  if (typeof sql !== "string" || typeof baseline !== "string") return undefined;
  return { sql, baseline };
}

export function draftFromKv(kv: KvBackend): DraftStore {
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<T>(step: () => Promise<T>, fallback: T): Promise<T> {
    const next = tail.then(step).catch((err) => {
      console.warn("[sql-workbench] draft persistence failed", err);
      return fallback;
    });
    tail = next;
    return next;
  }

  return {
    load(baseline) {
      return enqueue(async () => {
        const raw = await kv.get<unknown>(KEY);
        if (raw === undefined) return undefined;
        const record = readRecord(raw);
        if (!record || record.baseline !== baseline || record.sql === baseline) {
          await kv.delete(KEY);
          return undefined;
        }
        return record.sql;
      }, undefined);
    },
    save(draft) {
      return enqueue(async () => {
        if (draft.sql === draft.baseline) await kv.delete(KEY);
        else await kv.put(KEY, draft);
      }, undefined);
    },
    clear() {
      return enqueue(async () => {
        await kv.delete(KEY);
      }, undefined);
    },
  };
}

export async function openDraftStore(namespace?: string): Promise<DraftStore> {
  return draftFromKv(await openKv(namespace));
}
