---
title: SQL execution
description: How SQL Workbench runs SQLite in the browser, how Run differs from Check, and how failures recover.
---

The component runs real SQLite compiled to WebAssembly inside a dedicated module worker. The
database is held in memory; each mounted element owns its own engine instance.

## Runtime model

- `@sqlite.org/sqlite-wasm` runs in a module worker created from code inlined into
  `sql-workbench.js`.
- The SQLite database is a `:memory:` database inside that worker.
- The worker and WebAssembly module are part of the single-file bundle, so there are no runtime
  side requests for the engine and no SharedArrayBuffer or cross-origin isolation requirement.
- Calls are queued in the worker. One bench executes its statements sequentially.
- SQLite features work as they do in SQLite: joins, CTEs, window functions, transactions,
  constraints, foreign keys, and `CREATE`/`INSERT`/`UPDATE`/`DELETE`/`DROP`.

## Run

**Run query** (or `run()` from JavaScript) sends the SQL to the working database:

1. A blank query is a no-op and returns `undefined` from `run()`.
2. The worker splits the SQL into statements with SQLite's `sqlite3_complete` and
   executes each in order, so semicolons inside strings, comments, and trigger bodies
   stay part of their statement.
3. A run with more than one statement renders a compact query tab per executed statement in
   script order (`Query 1`, `Query 2`, ...). Each tab shows muted row-count metadata, or a red
   `Failed` label for a failing statement; the active query's SQL appears in a compact header
   above its result table along with execution time and row count. Result-bearing statements
   show their table, no-row statements show "Statement executed — no rows to show.", and a
   failing statement shows its error. A single-statement run renders its table directly with
   no tabs. Each result-bearing statement's active tab is what the Export control in the
   Results bar copies or downloads.
4. A successful run is journaled as a `query` event with `mode: "run"`.
5. An SQL error preserves SQLite's message verbatim and renders the explanation layer on top. It
   is journaled as a failed `query` event; statements that ran before the failure stay available
   in their tabs.

### Row cap

Each statement result holds at most **500 rows**. `rowCount` always reports the full number of
rows produced, and `truncated` is `true` when the result was cut short. Result export includes the
truncated note when applicable. A statement is still executed in full against the database.

### Data changes and Reset

Before running, the bench classifies the first statement as read-only or potentially mutating.
`SELECT`, `EXPLAIN`, and `VALUES` (and a `WITH` query whose main statement is `SELECT` or
`VALUES`) are treated as read-only. Any other lead statement marks the database as dirty even if
the statement subsequently errors, because an earlier statement in a multi-statement script may
already have applied.

**Reset data** is available only when the data is dirty. If a read-only run has left the data
fresh, clicking or calling `reset()` reports that the data is already fresh and does not re-seed or
record an event.

## Check

**Check answer** (or `checkAnswer` via keyboard/host) runs against a **throwaway database rebuilt
from the dataset's original seed statements**. The learner's working database is not touched, so
mutation attempts during a Check do not dirty their data.

The Check database contains the original dataset seed only. Tables imported from CSV are stored
in the working database and are not part of the seed script, so a Check query cannot see imported
CSV tables.

When a problem is loaded, Check grades the full result before the 500-row display cap is applied.
For a multi-statement script, the last statement with result columns is the one compared
against the test. The query outcome is still displayed verbatim, and the verdict is separate.
If the learner's working copy has diverged, the verdict includes a note that the check used
the original data.

Check journals a `query` event with `mode: "check"` and, when a problem is loaded, a `step` event
linked by `queryId`.

## Stop, timeouts, and recovery

A long-running query can be stopped: while a Run or Check is in flight, its button becomes
**Stop**; click it again to stop. Stopping:
2. The bench restarts the worker, reloads the current dataset seed, restores saved CSV imports,
   and refreshes the schema.
3. Because the in-memory database was destroyed, **data changes are discarded**; the status
   message says the query stopped and data was reset to the original.
4. The pending run rejects with `"Query stopped"`.

An unexpected engine crash uses the same recovery path and rejects with
`"engine restarted: <reason>"` or `"engine failed: <reason>"`. A worker request that exceeds the
timeout is treated as a dead worker: 120 seconds for run/check and 60 seconds for loading seed
statements.

If a statement errors while leaving an implicit transaction open, the worker rolls back so the
database is not stranded inside the transaction.

## Notes and limitations

- There is no SQL parser or query planner of the component's own; SQLite decides statement
  boundaries, syntax, and semantics.
- Check always uses the original seed, so graded exercises should produce a result from
  read-only queries. For mutation practice, use Run against the working database and inspect the
  result or journal; Check never grades the learner's mutated copy.
- A learner's working database is per mount and disappears on reload; only the dataset seed,
  imported CSV tables, journal, and draft persist in IndexedDB. See
  [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/).

## Related

- [Grading model](/sql-workbench/concepts/grading-model/)
- [Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/)
- [Errors and validation](/sql-workbench/concepts/errors-and-validation/)
- [Events](/sql-workbench/reference/events/)
