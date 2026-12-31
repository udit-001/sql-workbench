---
title: Import issues
description: Fix CSV import failures for file size, binary detection, delimiters, table name collisions, and persistence.
---

CSV import problems are reported in the import modal or the status line. Fix the file or table
name and try again; failed imports do not change the database.

## The file is skipped or rejected

| Message | Cause | Fix |
| --- | --- | --- |
| `Skipped <file> — the bench caps imports at 50 MB` | File exceeds 50 MB. | Split the file or load a subset. |
| `The file looks empty — nothing to import.` | No content or only whitespace. | Choose a non-empty CSV. |
| `This file looks binary … export it as UTF-8 CSV` | File is binary, UTF-16, or contains many control/NUL characters. | Export as UTF-8 CSV. |
| `Line N has X fields but expected Y. Check the delimiter setting.` | Rows have inconsistent column counts for the chosen delimiter. | Try the other delimiter (comma, semicolon, tab) or fix quoting/rows. |
| `"<name>" is already in use` | Table name collides with an existing sample table. | Pick another table name, or use **Use no sample data** when offered. |

## Delimiter and header problems

- The delimiter is auto-detected from the first line among comma, semicolon, and tab. Change it
  in the modal and the preview reparses.
- Quoted fields can contain commas, escaped quotes (`""`), and newlines.
- With **First row holds column names** checked, the first row becomes headers. Uncheck it to get
  generated names `col1`, `col2`, etc.
- Header cells are sanitized: lowercase letters, digits, underscores; punctuation becomes `_`;
  duplicates get `_2`, `_3`; names starting with a digit get `c_`. Empty fields become `NULL`.

## Table name surprises

Table names come from the filename stem, sanitized to lowercase letters, digits, and underscores.
Long names are capped at 48 characters. Empty names become `t`; digit-leading names get `t_`. You
can edit the name in the modal before importing. Importing over an existing imported table name
replaces that import after the transaction runs; use the confirmation controls accordingly.

## Imported table disappears after reload or reset

Imports are saved in IndexedDB per namespace and dataset. They should restore on reload and after
`reset()` for the same dataset. If they do not:

- Check whether IndexedDB is available. Private browsing or blocked site data can force the
  in-memory fallback, which does not persist.
- Check the namespace. A different `namespace` (or a different origin) has different storage.
- A dataset switch, clear to no sample data, or remove action deletes the stored CSV. Imports are
  never moved across datasets.
- If a table cannot be restored because its name now conflicts with a seed table, the status line
  reports which tables could not be restored and logs details to the console.

## Import fails with `Could not restore` in the status bar

Saved CSV restore logs the table names and console errors. Reloading on a clean dataset and
re-importing usually resolves it; inspect the console for the underlying SQLite error.

## Check answer says no such table for my CSV

**Check answer** runs against the original dataset seed, not the learner's working database, so
imported CSV tables are not present in the Check database. Use **Run query** for CSV exercises, or
convert the CSV into a fixture and load it as the dataset for graded work.

## Import button is missing

The **Import CSV** button lives in the full-mode top bar. In `mode="card"` the top bar is hidden,
but dragging a CSV file onto the bench still opens the import flow. If you need the button, use
full mode.

## Related

- [Importing CSV files](/sql-workbench/guides/importing-csv/)
- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
- [Common errors](/sql-workbench/troubleshooting/common-errors/)
