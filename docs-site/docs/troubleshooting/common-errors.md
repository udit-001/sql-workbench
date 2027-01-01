---
title: Common errors
description: What to do when SQL statements fail, the engine stops or restarts, or setup shows an error.
---

Most learner-facing errors come from the SQL itself and are safe to retry. Setup and engine
errors usually have a specific fix.

## SQL errors

The learner sees an explanation and, in full mode, can reveal SQLite's original message. The
journal always keeps the verbatim message.

| Message or symptom | Likely cause | Fix |
| --- | --- | --- |
| `no such column: regon` | Column typo or column is in another table. | Use the suggestion, check the schema panel, or join the table that has the column. |
| `no such table: order` | Table missing, wrong dataset, or CSV not imported in this session. | Check the dataset chip and schema panel; imported CSVs are not in the Check database. |
| `ambiguous column name: id` | Two joined tables both have the column. | Prefix it with a table or alias: `c.id`. |
| `must appear in the GROUP BY` | Selected column is neither grouped nor aggregated. | Add it to `GROUP BY` or wrap it in `COUNT`, `MAX`, etc. |
| `misuse of aggregate` / aggregate in `WHERE` | Filtering an aggregate in `WHERE`. | Move the condition to `HAVING`. |
| `unique constraint failed` | Inserted or updated duplicate key. | Change the value or remove the duplicate row. |
| `not null constraint failed` | Missing required column value. | Provide a value for the named column. |
| `foreign key constraint failed` | Child row references a missing parent, or deleting a referenced parent. | Insert the parent first or remove referencing rows. |
| `cannot start a transaction within a transaction` | `BEGIN` while a transaction is open. | Run `COMMIT` or `ROLLBACK`, then start the next transaction. |
| `incomplete input` | Unclosed parenthesis or quote. | Finish the statement. |
| `unrecognized token: "…"` | Stray character or wrong quoting. | Check punctuation before the token. |
| `no such function` | Typo or unsupported function. | Check the spelling; SQLite function names include `ROUND`, `SUM`, `UPPER`. |

If a multi-statement script fails halfway, earlier statements may already have run. The bench
marks the data dirty on any potentially mutating attempt; use **Reset data** to restore the seed.

## Engine messages

| Message | Meaning | What to do |
| --- | --- | --- |
| `Query stopped` | The learner pressed **Stop**. | Data was reset to the original seed and the engine restarted. Re-run when ready. |
| `no rows shown — blank query` | Running an empty editor. | Type SQL or call `run()` with non-blank SQL. |
| `engine restarted: <reason>` | A worker crash or timeout was recovered. | The seed and saved imports were reloaded. Retry the query. |
| `engine failed: <reason>` | Recovery could not restore the engine. | Reload the page. |
| `blank query — nothing to run` | `runGraded()` called with empty SQL. | Pass a SQL string. |

## Setup failures

| Message pattern | Cause | Fix |
| --- | --- | --- |
| `The dataset "<id>" didn't load — <url> is unreachable` | Network error or bad URL. | Check the path/URL and that the page is served over HTTP(S). |
| `nothing was served at <url>` | Fixture 404. | Copy the fixture to the expected path or fix `dataset`. |
| `returned HTTP <status>` | Server error or wrong route. | Check the hosting response and path. |
| `didn't return JSON` | File is missing, HTML, or invalid JSON. | Fix the fixture file and reload. |
| `"id" must match its name` / requested id mismatch | Fixture `id` does not match the reference's last segment. | Rename the file or fix `id`. |
| `only loads "sqlite-dataset"` / `version 1` | Unsupported fixture kind or version. | Use `kind: "sqlite-dataset"` and `version: 1`. |
| `declares an encoding` | Fixture includes base64/`encoding`. | Put plain SQL in `reset.sql` and remove `encoding`. |
| `"test" attribute is not valid JSON` / missing | Malformed problem test. | Provide a JSON array of row arrays, e.g. `'[["Ada",2]]'`. |
| `missing #id — BENCH_TEMPLATE out of sync` | Internal wiring failure. | Indicates a broken build; reinstall the released artifact. |

## Page shows an empty dropdown (playground)

The playground page loads `standalone.js`, which contains both the component and the dataset
picker chrome. Loading `sql-workbench.js` directly on the playground page leaves the picker empty.
Use the deployed `/sql-workbench/playground/` page or load the `standalone.js` bundle.

## Related

- [Errors and validation](/sql-workbench/concepts/errors-and-validation/)
- [Dataset issues](/sql-workbench/troubleshooting/dataset-issues/)
- [Import issues](/sql-workbench/troubleshooting/import-issues/)
- [FAQ](/sql-workbench/troubleshooting/faq/)
