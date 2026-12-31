import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Expectation } from "../src/bench-kit/verify";

type Request =
  | { op: "load"; statements: string[] }
  | { op: "run"; sql: string; expect?: Expectation }
  | { op: "check"; sql: string; expect?: Expectation };

async function startWorker() {
  const postMessage = vi.fn();
  const worker = {
    postMessage,
    onmessage: async (_event: { data: Request & { id: number } }) => {},
  };
  vi.stubGlobal("self", worker);
  await import("../src/bench-kit/wasm/sqlite.worker");
  let nextId = 0;
  return async (request: Request) => {
    const id = ++nextId;
    await worker.onmessage({ data: { id, ...request } });
    return postMessage.mock.calls.find(([reply]) => reply.id === id)?.[0];
  };
}

const seed: Request = { op: "load", statements: ["CREATE TABLE books (id); INSERT INTO books VALUES (42);"] };
const read: Request = { op: "run", sql: "SELECT id FROM books;" };

function okReply(statement: Record<string, unknown>, result: Record<string, unknown> = {}) {
  return { ok: true, result: { kind: "ok", statements: [{ kind: "ok", ...statement }], ...result } };
}

describe("SQLite worker seed replacement", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps the active database if a new seed fails partway through", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = await startWorker();
    await send(seed);
    const failure = await send({ op: "load", statements: ["CREATE TABLE partial (id);", "SELECT * FROM missing;"] });
    expect(failure).toMatchObject({ ok: false, error: expect.stringContaining("no such table: missing") });
    expect(await send(read)).toMatchObject(okReply({ rows: [[42]] }));
    expect(await send({ op: "run", sql: "SELECT name FROM sqlite_schema;" })).toMatchObject(
      okReply({ rows: [["books"]] }),
    );
    await send({ op: "load", statements: ["CREATE TABLE next (id);"] });
    expect(await send({ op: "run", sql: "SELECT name FROM sqlite_schema;" })).toMatchObject(
      okReply({ rows: [["next"]] }),
    );
  });

  it("does not replace a seed when load and run both wait for initialization", async () => {
    const send = await startWorker();
    const [loaded, queried] = await Promise.all([send(seed), send(read)]);
    expect(loaded).toMatchObject({ ok: true });
    expect(queried).toMatchObject(okReply({ rows: [[42]] }));
  });

  it("rolls back a transaction left open by a failed script", async () => {
    const send = await startWorker();
    const failed = await send({
      op: "run",
      sql: "BEGIN; CREATE TABLE partial (a); SELECT * FROM missing; COMMIT;",
    });
    expect(failed.result.kind).toBe("error");
    expect(failed.result.message).toContain("no such table: missing");
    expect(failed.result.statements).toHaveLength(3);
    expect(failed.result.statements.at(-1)).toMatchObject({
      kind: "error",
      sql: "SELECT * FROM missing;",
    });
    expect(await send({ op: "run", sql: "SELECT name FROM sqlite_schema;" })).toMatchObject(
      okReply({ rows: [] }),
    );
    const nextImport = await send({
      op: "run",
      sql: "BEGIN; CREATE TABLE t (a); INSERT INTO t VALUES (1); COMMIT;",
    });
    expect(nextImport).toMatchObject({ ok: true, result: { kind: "ok" } });
    expect(await send({ op: "run", sql: "SELECT a FROM t;" })).toMatchObject(
      okReply({ rows: [[1]] }),
    );
  });

  it("keeps a learner's open transaction after a failed query", async () => {
    const send = await startWorker();
    await send({ op: "run", sql: "CREATE TABLE t (a);" });
    await send({ op: "run", sql: "BEGIN;" });
    await send({ op: "run", sql: "INSERT INTO t VALUES (1);" });
    const failed = await send({ op: "run", sql: "SELECT * FROM t WHERE typo;" });
    expect(failed).toMatchObject({
      ok: true,
      result: { kind: "error", message: expect.stringContaining("no such column") },
    });
    expect(await send({ op: "run", sql: "COMMIT;" })).toMatchObject({
      ok: true,
      result: { kind: "ok" },
    });
    expect(await send({ op: "run", sql: "SELECT a FROM t;" })).toMatchObject(
      okReply({ rows: [[1]] }),
    );
  });

  it("grades the full result before capping rows at 500", async () => {
    const send = await startWorker();
    const rows = Array.from({ length: 600 }, (_, i) => [i]);
    const reply = await send({
      op: "run",
      sql: "WITH RECURSIVE n(x) AS (SELECT 0 UNION ALL SELECT x + 1 FROM n WHERE x < 599) SELECT x FROM n;",
      expect: { rows },
    });
    expect(reply).toMatchObject(
      okReply({ truncated: true, rowCount: 600 }, { match: { ok: true } }),
    );
    expect(reply.result.statements[0].rows).toHaveLength(500);
  });

  it("caps an ungraded run at 500 rows while reporting the true count", async () => {
    const send = await startWorker();
    const reply = await send({
      op: "run",
      sql: "WITH RECURSIVE n(x) AS (SELECT 0 UNION ALL SELECT x + 1 FROM n WHERE x < 599) SELECT x FROM n;",
    });
    expect(reply).toMatchObject(okReply({ truncated: true, rowCount: 600 }));
    expect(reply.result.statements[0].rows).toHaveLength(500);
    expect(reply.result.match).toBeUndefined();
  });

  it("checks against the original seed after the learner mutates their database", async () => {
    const send = await startWorker();
    await send(seed);
    await send({ op: "run", sql: "DELETE FROM books;" });
    expect(await send(read)).toMatchObject(okReply({ rows: [] }));

    const checked = await send({
      op: "check",
      sql: "SELECT id FROM books;",
      expect: { rows: [[42]] },
    });
    expect(checked).toMatchObject(okReply({ rows: [[42]] }, { match: { ok: true } }));
    expect(await send(read)).toMatchObject(okReply({ rows: [] }));
  });

  it("does not apply a mutation from Check to the learner's database", async () => {
    const send = await startWorker();
    await send(seed);
    await send({ op: "run", sql: "INSERT INTO books VALUES (7);" });

    const checked = await send({ op: "check", sql: "DELETE FROM books;" });
    expect(checked).toMatchObject({ ok: true, result: { kind: "ok" } });
    expect(await send({ op: "run", sql: "SELECT id FROM books ORDER BY id;" })).toMatchObject(
      okReply({ rows: [[7], [42]] }),
    );
  });

  it("grades Check's full result before capping rows at 500", async () => {
    const send = await startWorker();
    await send(seed);
    const rows = Array.from({ length: 600 }, (_, i) => [i]);
    const reply = await send({
      op: "check",
      sql: "WITH RECURSIVE n(x) AS (SELECT 0 UNION ALL SELECT x + 1 FROM n WHERE x < 599) SELECT x FROM n;",
      expect: { rows },
    });
    expect(reply).toMatchObject(
      okReply({ truncated: true, rowCount: 600 }, { match: { ok: true } }),
    );
    expect(reply.result.statements[0].rows).toHaveLength(500);
  });

  it("serializes Check behind a queued load", async () => {
    const send = await startWorker();
    const [loaded, checked] = await Promise.all([
      send(seed),
      send({ op: "check", sql: "SELECT id FROM books;", expect: { rows: [[42]] } }),
    ]);
    expect(loaded).toMatchObject({ ok: true });
    expect(checked).toMatchObject(okReply({ rows: [[42]] }, { match: { ok: true } }));
  });

  it("runs the next queued request after a failed one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = await startWorker();
    const [failed, next] = await Promise.all([
      send({ op: "load", statements: ["SELECT * FROM missing;"] }),
      send(seed),
    ]);
    expect(failed).toMatchObject({ ok: false });
    expect(next).toMatchObject({ ok: true });
    expect(await send(read)).toMatchObject(okReply({ rows: [[42]] }));
  });
});

describe("SQLite worker multi-statement scripts", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns every result-bearing statement in script order", async () => {
    const send = await startWorker();
    const reply = await send({ op: "run", sql: "SELECT 1 AS a; SELECT 2 AS b, 3 AS c;" });
    expect(reply).toMatchObject({
      ok: true,
      result: {
        kind: "ok",
        statements: [
          { kind: "ok", sql: "SELECT 1 AS a;", columns: ["a"], rows: [[1]], rowCount: 1, truncated: false },
          {
            kind: "ok",
            sql: "SELECT 2 AS b, 3 AS c;",
            columns: ["b", "c"],
            rows: [[2, 3]],
            rowCount: 1,
            truncated: false,
          },
        ],
      },
    });
    expect(reply.result.statements).toHaveLength(2);
  });

  it("does not split on semicolons inside strings, comments, or trigger bodies", async () => {
    const send = await startWorker();
    const strings = await send({
      op: "run",
      sql: "SELECT 'a;b' AS s; -- trailing; comment\nSELECT 2 AS t;",
    });
    expect(strings.result.statements).toHaveLength(2);
    expect(strings.result.statements[0]).toMatchObject({ kind: "ok", rows: [["a;b"]] });
    expect(strings.result.statements[1]).toMatchObject({ kind: "ok", rows: [[2]] });

    const trigger = await send({
      op: "run",
      sql: "CREATE TABLE t(x); CREATE TRIGGER tr AFTER INSERT ON t BEGIN UPDATE t SET x = x + 1; END; INSERT INTO t VALUES (1); SELECT x FROM t;",
    });
    expect(trigger).toMatchObject({ ok: true, result: { kind: "ok" } });
    expect(trigger.result.statements).toHaveLength(4);
    expect(trigger.result.statements.at(-1)).toMatchObject({ kind: "ok", rows: [[2]] });
  });

  it("keeps earlier statements in statements when a later statement fails", async () => {
    const send = await startWorker();
    const reply = await send({
      op: "run",
      sql: "CREATE TABLE t(x); SELECT 1 AS a; SELECT * FROM missing; SELECT 2;",
    });
    expect(reply).toMatchObject({
      ok: true,
      result: {
        kind: "error",
        message: expect.stringContaining("no such table: missing"),
        statements: [
          { kind: "ok", columns: [] },
          { kind: "ok", rows: [[1]] },
          { kind: "error", message: expect.stringContaining("no such table: missing") },
        ],
      },
    });
    expect(reply.result.statements).toHaveLength(3);
  });

  it("executes leading statements and grades the last result-bearing statement", async () => {
    const send = await startWorker();
    const reply = await send({
      op: "run",
      sql: "CREATE TEMP TABLE t(x); INSERT INTO t VALUES (7); SELECT x FROM t;",
      expect: { rows: [[7]], columns: ["x"] },
    });
    expect(reply).toMatchObject({
      ok: true,
      result: {
        kind: "ok",
        match: { ok: true },
        statements: [
          { kind: "ok", columns: [] },
          { kind: "ok", columns: [] },
          { kind: "ok", columns: ["x"], rows: [[7]] },
        ],
      },
    });
    expect(reply.result.statements).toHaveLength(3);
  });
});
