---
title: Features
description: What SQL Workbench includes, how it runs, and where it fits in lessons and applications.
---

SQL Workbench is a self-contained practice environment for SQLite. Everything the learner
needs runs in the browser tab; the host page only provides the script and the element.

## A real SQLite engine

The component loads `@sqlite.org/sqlite-wasm` in a dedicated module worker and keeps the database
in memory. Queries use SQLite syntax and behavior, including joins, subqueries, CTEs, window
functions, transactions, constraints, and foreign keys. There is no server, no query proxy, and
no special response format to adapt.

The engine is bundled inside `sql-workbench.js`, including its worker and WebAssembly module, so
the component artifact has no runtime side requests for the engine. See
[SQL execution](/sql-workbench/concepts/sql-execution/) for the execution and recovery model.

## Graded exercises without extra UI

Give an element a `test` attribute and child prompt text. The component shows a **Check answer**
button and grades the learner's result against the expected rows. **Run** stays exploratory and
never shows a verdict.

Grading compares result rows, not query text, so any correct query passes. Tests can check row
order, column names, or expected error messages through the `setProblem()` API. See
[Creating graded exercises](/sql-workbench/guides/graded-exercises/) and the
[Grading model](/sql-workbench/concepts/grading-model/).

## Bundled datasets and custom fixtures

Five teaching datasets ship in `public/fixtures/`:

- **Bookshop** — first `SELECT`, `WHERE`, `ORDER BY`, `LIKE`, and `IS NULL`.
- **E-commerce** — customers, products, orders, and line items for joins and grouping.
- **Bike rentals** — 727 rentals across 16 stations for grouping and date analysis.
- **Food delivery** — 586 orders for `CASE WHEN`, subqueries, CTEs, and window functions.
- **Chinook** — an 11-table music-store schema for realistic multi-table joins.

A fixture is a plain JSON file containing readable `CREATE TABLE` and `INSERT` SQL. Load one with
a slug, a root-relative path, or an absolute URL. See
[Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/).

## CSV import

Drag one or more CSV files onto the bench or use **Import CSV**. A modal previews each file,
detects the delimiter, and lets the learner adjust the table name, delimiter, and header row
before importing. Parsing runs in a worker with progress. Imported tables appear in the schema
panel and diagram with a `yours` badge.

Imports are capped at 50 MB per file, persist per dataset and namespace, and are removed after
confirmation when switching datasets. See [Importing CSV files](/sql-workbench/guides/importing-csv/).

## Schema and diagram tools

The sidebar lists every table and its columns for the current database, including imported
tables. Clicking a column inserts its name into the editor; **Preview** opens the table's first
100 rows without running a query or touching your results. The Diagram tab draws table boxes
and foreign-key relationships in a layered layout. On mobile, the bench provides section tabs for
Schema, Query, Results, Diagram, and History.

## Tidy SQL

**Tidy SQL** reformats the editor text with SQLite syntax: keywords are uppercased and major
clauses move onto their own lines. It never runs the query, changes results, or writes to
History. After a rewrite the button becomes **Undo tidy** until the learner edits the text again;
already tidy input is left alone, and invalid syntax leaves the text untouched with a note naming
the line and column. Tidy SQL is available in full mode only.

## New query

**New query** empties the editor and clears the results, the saved draft, and any Check verdict so
you can start fresh. It keeps your dataset, imported tables, and journal, and is disabled when the
editor is empty and no results are shown. New query is available in full mode only.

## A practice journal

Every run, check, reset, import, and imported-table removal can be recorded as a journal event.
The History tab lists recent events, and **Export Markdown** produces a day-grouped practice log.
Hosts can listen to the `workbench-event` DOM event or read the journal with `events()`. The
journal keeps the newest 2,000 events per namespace in IndexedDB.

See [Tracking learner activity](/sql-workbench/guides/tracking-learner-activity/) and
[Events](/sql-workbench/reference/events/).

## Draft recovery

The editor remembers unfinished work in the current namespace. A draft restores on reload when it
still matches the starter text it was edited from. Programmatic changes such as switching a
problem or dataset start from the new baseline and clear the old draft. See
[Configuring starter queries](/sql-workbench/guides/starter-queries/) and
[Storage and persistence](/sql-workbench/concepts/storage-and-persistence/).

## Helpful errors

SQLite's error message is always preserved verbatim. When SQL Workbench recognizes a common
mistake, it adds a plain-language explanation above the original text and, when the loaded schema
offers one, a did-you-mean suggestion. In full mode the learner can toggle between the explanation
and SQLite's original message; card mode shows the explanation when available. See
[Errors and validation](/sql-workbench/concepts/errors-and-validation/).

## Card mode for lesson drills

`mode="card"` removes the top bar, schema sidebar, tabs, status bar, and empty state. The drill
keeps the prompt, editor, **Run**, **Reset data**, and, when a `test` is set, **Check answer**.
Use card mode inside a lesson where the surrounding page supplies context. See
[Card mode](/sql-workbench/guides/card-mode/).

## Theming and styling hooks

The bench follows the host page's theme, OS color scheme, or a theme relay message. Override
`--wb-*` custom properties on the element for a full palette change, and target the exposed CSS
parts for layout details. See [Customizing appearance](/sql-workbench/guides/customizing-appearance/),
[CSS custom properties](/sql-workbench/reference/css-custom-properties/), and
[CSS parts](/sql-workbench/reference/css-parts/).

## Data isolation and privacy

Every instance has its own in-memory database. Persistent state is keyed by the `namespace`
attribute in browser IndexedDB under `sqlwb:<namespace>`. SQL Workbench sends no telemetry and
requires no backend. See [Data isolation](/sql-workbench/concepts/data-isolation/) and
[Storage and persistence](/sql-workbench/concepts/storage-and-persistence/).

## Standalone playground

The [standalone playground](https://udit-001.github.io/sql-workbench/playground/) is a
full-page application built from the same bench implementation. It adds a dataset picker and
URL-driven dataset selection on top of the component. Open it directly in a new tab; it is a
separate experience from an embedded exercise.
