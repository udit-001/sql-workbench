---
title: Errors and validation
description: How SQL errors, setup failures, and input validation are surfaced and preserved for both learners and hosts.
---

SQL Workbench separates SQL errors the learner can fix from infrastructure failures and setup
mistakes. SQLite's message is never rewritten; explanations are added around it.

## SQL execution errors

An SQL error returns a failed outcome with the verbatim engine message. The UI shows the message
and, when a known pattern matches, a plain-language explanation and optional suggestion above it.
The journal stores the verbatim text.

In full mode, the explanation appears with a **Show original message** toggle that reveals
SQLite's original text. If no pattern matches, the original message shows directly. In card mode,
only the explanation is shown when available.

The explanation layer recognizes these patterns using the loaded schema for suggestions:

| Pattern | Example explanation |
| --- | --- |
| `no such column: name` | "There's no column called "name"" plus a did-you-mean suggestion or a hint that it may be in another table. |
| `no such table: name` | "There's no table called "name"" plus a did-you-mean or a pointer to the schema panel. |
| `must appear in the GROUP BY` | Every selected column must be grouped; add it to GROUP BY or wrap it in an aggregate. |
| Aggregate misuse | Aggregates like SUM() can't be filtered in WHERE; move the condition to HAVING. |
| `ambiguous column name` | The column exists in more than one table; prefix it with a table or alias. |
| `unique constraint failed` | That value already exists; change it or remove the duplicate row. |
| `not null constraint failed` | The column is required and can't be NULL. |
| `foreign key constraint failed` | The row is referenced by another table; add or remove related rows first. |
| Transaction already open | A transaction is already open; COMMIT or ROLLBACK before starting another. |
| `incomplete input` | The query ends too soon; check parentheses and quotes. |
| `unrecognized token` | SQLite doesn't recognize the token; check for a stray character. |
| `no such function` | There is no function with that name; check spelling and SQLite function support. |

Did-you-mean suggestions compare the misspelled name against the loaded tables and columns with a
small edit-distance budget. If no candidate is close enough, the hint falls back to spelling or
schema guidance.

## Infrastructure and engine failures

- **Stop:** the pending run rejects with `"Query stopped"` and the bench restarts the engine from
  the current seed, restoring saved imports.
- **Crash or timeout:** the engine is restarted and re-seeded; the pending operation rejects with
  `"engine restarted: <reason>"` or `"engine failed: <reason>"`. If recovery itself fails, the
  bench shows a setup error asking for a page reload.
- **Blank `run()`:** returns `undefined` and journals nothing.
- **Blank `runGraded()`:** rejects with `"blank query — nothing to run"`.

## Setup errors

Setup failures are shown as a prominent panel in the results area and block the run controls.

- A missing or malformed fixture file shows the fixture error message: unreachable URL, HTTP
  status, non-JSON response, or any schema validation failure described in
  [Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/).
- An invalid `test` attribute shows a message naming the `test` attribute and the JSON parse or
  shape problem.
- A missing element id during template wiring throws immediately during mount ("missing #id —
  BENCH_TEMPLATE out of sync with mount()"). This is an internal integration guard.
- Calling a component method while disconnected or before connect throws
  `"sql-workbench is not connected"`.

## CSV validation

- Files larger than 50 MB are skipped with a status message.
- Empty files are rejected.
- Binary content in the leading sample is rejected with advice to export UTF-8 CSV.
- Rows with a different field count than the first row are rejected with the line number and a
  delimiter hint.
- Table names and column names are sanitized, not rejected. Name collisions with existing tables
  show an import error and, when a sample dataset is loaded, an action to switch to no sample
  data.

## URL and fixture validation

- `?dataset=` on the standalone page accepts only bare slugs matching lowercase letters, digits,
  and hyphens. Other values are ignored and explained in a visible note.
- Fixtures reject base64 or other `encoding` fields; seeds must stay readable SQL.
- The fixture `id` must match the requested dataset id.

## Related

- [Common errors](/sql-workbench/troubleshooting/common-errors/)
- [Dataset issues](/sql-workbench/troubleshooting/dataset-issues/)
- [Import issues](/sql-workbench/troubleshooting/import-issues/)
- [Grading model](/sql-workbench/concepts/grading-model/)
