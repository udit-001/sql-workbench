---
title: FAQ
description: Short answers about hosting, privacy, frameworks, grading, standalone use, and limits.
---

## Is there a full SQL environment I can use right now?

Yes. The [standalone playground](https://udit-001.github.io/sql-workbench/standalone.html) opens a
full-page bench with a dataset picker and saves state in the browser. It needs no install and no
account. The docs site embeds the same component for examples.

## Does SQL Workbench send data to a server?

No. SQLite runs in the browser, and journals, drafts, and imported CSVs stay in local IndexedDB.
The only network request from the component is fetching the dataset fixture JSON, plus loading the
`sql-workbench.js` script itself. Cross-origin fixture hosts see a normal request.

## Which frameworks support it?

Any framework that renders custom elements. It is a standard `<sql-workbench>` element; there is
no React or framework wrapper. Load `sql-workbench.js` once per page and render the element with
your template syntax. Use `ref` or `querySelector` for methods and listen for DOM events.

## Why is `sql-workbench.js` about 1.5 MB?

It embeds SQLite compiled to WebAssembly, its worker, and all component styles in one file so the
engine needs no side requests and works without SharedArrayBuffer or cross-origin isolation. The
gzipped transfer is roughly 620 KB.

## Can I use multiple benches on one page?

Yes. Give each `<sql-workbench>` a unique `namespace` so journals, drafts, and imported tables do
not collide. Each element has its own SQLite database in memory. Each element also needs its own
height style.

## Why does my dataset fail to load from a nested page?

A bare `dataset="ecommerce"` resolves `fixtures/ecommerce.json` relative to the page URL. On a
nested route, use a root-relative path or absolute URL such as
`dataset="/lessons/one/fixtures/ecommerce.json"`. See
[Dataset issues](/sql-workbench/troubleshooting/dataset-issues/).

## Why does `file://` not work?

Module scripts and `fetch()` for fixtures are restricted on many `file://` pages. Serve the page
over `http://localhost` or HTTPS.

## Can a learner's import be graded?

No. **Check answer** and `runGraded()` run against a throwaway database built from the dataset's
original seed SQL, which does not include CSV imports. Use a fixture for data that must be graded,
or use **Run query** for CSV practice.

## Does it support PostgreSQL or MySQL?

No. The engine is SQLite via `@sqlite.org/sqlite-wasm`. SQL features follow SQLite's syntax and
semantics.

## Why are only 500 rows shown?

The results display caps rows at 500 to keep the page responsive. `rowCount` and the status line
report the true total, and result export notes when output was truncated. Grading uses the full
result before the cap.

## Why did Check mark my query wrong when the rows look right?

Check compares column names only if the problem declares `columns`, compares rows order-insensitively
unless `order: true`, treats `NULL` as distinct from empty text, and matches numbers at the
precision written in the expected row. Read the miss detail; it names the row, count, columns, or
error mismatch. See [Grading model](/sql-workbench/concepts/grading-model/).

## How do I show multiple problems in one place?

The component has no problem list or progress UI by design. Load one problem per element, or call
`setProblem()` from your host page to swap the prompt, starter query, and test. Listen for `step`
events to track pass/miss results.

## Can I change the colors or hide parts of the UI?

Use card mode to remove chrome, override `--wb-*` custom properties for colors and fonts, and use
`::part()` for the exposed elements. See [Customizing appearance](/sql-workbench/guides/customizing-appearance/).

## Where are the source and releases?

Source: [github.com/udit-001/sql-workbench](https://github.com/udit-001/sql-workbench). Release
artifacts: [GitHub Releases](https://github.com/udit-001/sql-workbench/releases).

## Related

- [Common errors](/sql-workbench/troubleshooting/common-errors/)
- [Dataset issues](/sql-workbench/troubleshooting/dataset-issues/)
- [Import issues](/sql-workbench/troubleshooting/import-issues/)
- [Open the standalone playground](https://udit-001.github.io/sql-workbench/standalone.html)
