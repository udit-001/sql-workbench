---
title: Importing CSV files
description: Load one or more CSV files as SQL tables, choose delimiter and header settings, and manage saved imports.
---

Learners can bring their own data into the bench without server uploads. Parsing and table creation
happen entirely in the browser.

## What you will accomplish

Import a CSV as a queryable SQLite table, understand how values are typed, and remove or persist
imports correctly.

## Prerequisites

- Full-mode workbench (the **Import CSV** button is part of the top bar) or any mode for drag and
  drop.
- A UTF-8 CSV file no larger than 50 MB.

## Step by step

1. **Choose or drop a CSV.** Click **Import CSV** in the top bar, select one or more files, or
   drag CSV files anywhere onto the bench. Multiple files queue and import one at a time.

2. **Review the preview.** The modal shows the filename, size, detected row and column counts,
   and a preview table. The delimiter is auto-detected from the first line among comma, semicolon,
   and tab; you can change it. The **First row holds column names** checkbox is on by default.

3. **Check the table name.** The table name is derived from the filename and sanitized to
   lowercase letters, digits, and underscores. You can edit it before importing. Names starting
   with a digit get a `t_` prefix; empty names become `t`.

4. **Import.** The button shows the number of rows it will insert. Parsing runs in a worker with a
   progress percentage; the insert runs as one transaction. When it finishes, the schema panel
   and diagram include the new table with a `yours` badge.

5. **Query it.** If the editor was empty, the bench inserts a starter query for the new table.
   Otherwise run your own query against the table name.

```sql
SELECT *
FROM orders_csv
ORDER BY total_amount DESC
LIMIT 10;
```

## Example CSV

```csv title="orders.csv"
order_id,customer,region,total
1,Ada,Europe,129.50
2,Lin,Asia,42
3,Sam,Europe,
```

Importing this file with the header on creates a table with four columns. Empty fields become
`NULL`, not empty strings. The inferred types are `INT`, `REAL`, or `TEXT` per column:

- `order_id` -> `INT`
- `customer` -> `TEXT`
- `region` -> `TEXT`
- `total` -> `REAL` (numbers with decimals; empty cells become `NULL`)

## Behavior and limits

- **Size cap:** files over 50 MB are skipped with a status message.
- **Parsing:** RFC 4180-style quoting is supported, including quoted fields with embedded commas,
  quotes, and newlines. Every row must have the same field count as the first row; otherwise the
  modal reports the line number and suggests checking the delimiter.
- **Binary detection:** a leading sample with NUL bytes, control characters, or replacement
  characters is rejected as a binary file. Re-save as UTF-8 CSV.
- **Empty files** are rejected with a clear message.
- **Column names:** header cells are sanitized like table names. Duplicate names receive `_2`,
  `_3`, and so on. Without a header, columns are named `col1`, `col2`, etc.
- **Persistence:** imported CSV tables are stored in IndexedDB per `namespace` and dataset. They
  survive reloads and `reset()` for the same dataset.
- **Switching datasets:** switching to another dataset or clearing to no sample data discards
  imported tables after a confirmation prompt. They are never replayed into the new dataset.
- **Removing a table:** imported tables have a remove control in the schema panel. Removing asks
  for confirmation, drops the SQL table, deletes the stored CSV, clears the last query result, and
  journals a `csv-import-removed` event.
- **Name collisions:** importing over the same imported table name replaces that import. A name
  already used by a sample table shows an error with an option to switch to no sample data when
  available.
- **Events:** a successful import journals a `csv-import` event with the table name and row count.

## Notes and limitations

- Imports are not included in the Check database. **Check answer** for a graded exercise runs
  against the original dataset seed only; queries that need an imported table should be run with
  **Run query**, or the exercise should use a fixture instead.
- Import parsing and insertion happen client-side; there is no upload endpoint.
- When IndexedDB is unavailable, the bench keeps working for the current session but imports do
  not persist across reloads.

## Related

- [Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/)
- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
- [Import issues](/sql-workbench/troubleshooting/import-issues/)
- [Events](/sql-workbench/reference/events/)
