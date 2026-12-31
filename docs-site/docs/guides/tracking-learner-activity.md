---
title: Tracking learner activity
description: Listen for journal events, read the session journal, and export a Markdown practice log.
---

Every meaningful action can be recorded locally and observed by the host page. You can react to
runs, graded checks, imports, resets, and table-count changes without reading the shadow root.

## What you will accomplish

Subscribe to `workbench-event`, read stored events with `events()`, and export the journal as
Markdown.

## Prerequisites

- A working embed. See [Embedding in a website](/sql-workbench/guides/embedding/).

## Listen to live events

`workbench-event` fires for every journaled event. The event detail uses the same shapes as the
stored journal entries.

```html
<sql-workbench
  id="lesson-bench"
  namespace="lesson-1"
  dataset="/fixtures/ecommerce.json"
  style="display:block;height:560px"
></sql-workbench>

<script>
  const bench = document.getElementById("lesson-bench");

  bench.addEventListener("workbench-event", (event) => {
    const detail = event.detail;

    if (detail.type === "query") {
      console.log("query", detail.mode, detail.ok ? `${detail.rows} rows` : detail.error);
    }

    if (detail.type === "step") {
      console.log("grade", detail.title ?? detail.queryId, detail.outcome);
    }
  });
</script>
```

The event types are:

- `query` — a Run (`mode: "run"`) or Check (`mode: "check"`), with SQL, result summary, or
  verbatim error.
- `step` — a graded Check outcome (`pass` or `miss`), linked to its query by `queryId`.
- `csv-import` — a CSV table imported (`name`, `rows`).
- `csv-import-removed` — an imported table removed (`name`).
- `dataset-reset` — dataset loaded, reset, or cleared (`fixture`).

See [Events](/sql-workbench/reference/events/) for every field.

## Read the stored journal

`events()` resolves to the stored events newest-first. It reads the same IndexedDB-backed journal
shown in the History tab.

```js
const events = await bench.events();
const checks = events.filter((event) => event.type === "step");
console.log(`${checks.length} graded checks`);
```

## Export a Markdown practice log

`exportMarkdown()` returns a day-grouped Markdown document with fenced SQL blocks, row counts,
execution times, verbatim errors, and pass/miss outcomes.

```js
const markdown = await bench.exportMarkdown();
await navigator.clipboard.writeText(markdown);
```

The same export is available in the History tab as **Export Markdown** in full mode.

## Expected result

- Running a query fires one `workbench-event` with `type: "query"` and `mode: "run"`.
- Checking an answer fires a `query` event with `mode: "check"`, followed by a paired `step` event.
- Importing a CSV fires `csv-import` after the table is created.
- `events()` returns the same events in newest-first order.
- `exportMarkdown()` returns a readable log grouped by local calendar day.

## Journal behavior and limits

- Events are stored in IndexedDB per namespace under `sqlwb:<namespace>` and capped at the newest
  2,000 events.
- Repeating the exact same preceding attempt does not add a duplicate entry, except that runs
  which may mutate data are always recorded.
- A `step` event is written only for Check on a loaded problem. Run never writes `step`.
- `actor` defaults to `"learner"` when omitted. Author pre-flight and agent runs can pass
  `{ actor: "agent" }` to `run()` or `runGraded()`.
- When IndexedDB is unavailable, the journal keeps entries for the current session in memory and
  does not persist them.

## Also listen for table-count changes

`state-change` fires when the number of tables in the database changes, including on the first
schema load.

```js
bench.addEventListener("state-change", (event) => {
  console.log("table count", event.detail.tableCount);
});
```

## Related

- [Events](/sql-workbench/reference/events/)
- [JavaScript methods](/sql-workbench/reference/methods/)
- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
- [Creating graded exercises](/sql-workbench/guides/graded-exercises/)
