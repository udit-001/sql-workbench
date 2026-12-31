---
title: Events
description: DOM events dispatched by sql-workbench and the exact event detail shapes for journal and state changes.
---

The element dispatches two custom events. Listen on the element itself; neither event bubbles.

## `workbench-event`

Dispatched for every journaled event after it is appended to storage and the History view is
refreshed. `event.detail` is one of five shapes.

```html
<sql-workbench id="bench" namespace="lesson-1" dataset="ecommerce"></sql-workbench>
<script>
  const bench = document.getElementById("bench");
  bench.addEventListener("workbench-event", (event) => {
    console.log(event.detail.type, event.detail);
  });
</script>
```

### `query`

Written by Run and Check.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique event id. |
| `type` | `"query"` | — |
| `ts` | number | Epoch milliseconds. |
| `fixture` | string | Dataset id, or `"empty"`. |
| `sql` | string | Trimmed SQL text. |
| `mode` | `"run" \| "check"` | Run vs Check. |
| `actor` | `"learner" \| "agent"` | Omitted for legacy learner events; defaults to learner. |
| `ok` | boolean | Success discriminator. |
| `rows` / `ms` | number | Present when `ok: true`: row count before cap and execution milliseconds. |
| `error` | string | Present when `ok: false`: verbatim SQLite error. |

### `step`

Written only by a graded Check when a problem is loaded. Paired with the `query` event through
`queryId`.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique event id. |
| `type` | `"step"` | — |
| `ts` | number | Epoch milliseconds. |
| `fixture` | string | Dataset id at attempt time. |
| `queryId` | string | `id` of the paired `query` event. |
| `title` | string? | Problem title from `label`/`setProblem`. |
| `concept` | string? | Problem concept tag. |
| `outcome` | `"pass" \| "miss"` | Grading result. |
| `actor` | `"learner" \| "agent"` | Omitted defaults to learner. |

### `csv-import`

Written after a CSV table is created or replaced.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique event id. |
| `type` | `"csv-import"` | — |
| `ts` | number | Epoch milliseconds. |
| `name` | string | Sanitized SQL table name. |
| `rows` | number | Number of imported rows. |

### `csv-import-removed`

Written after an imported table is removed and dropped.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique event id. |
| `type` | `"csv-import-removed"` | — |
| `ts` | number | Epoch milliseconds. |
| `name` | string | Removed table name. |

### `dataset-reset`

Written when a dataset is loaded through a switch, cleared, or reset after dirtying data. Not
written for a clean no-op reset.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique event id. |
| `type` | `"dataset-reset"` | — |
| `ts` | number | Epoch milliseconds. |
| `fixture` | string | Dataset id, or `"empty"` for cleared. |

## `state-change`

Dispatched when the number of tables in the database changes, including when the first schema
load reports a count. `event.detail`:

| Field | Type | Notes |
| --- | --- | --- |
| `tableCount` | number | Current number of user tables. |

```js
bench.addEventListener("state-change", (event) => {
  console.log("tables:", event.detail.tableCount);
});
```

Use it to hide onboarding UI once the learner has created or loaded a table. Imported CSV tables
and dataset switches also update the count.

## Journal semantics

- A Run journals one `query` event (`mode: "run"`). It never writes a `step`.
- A Check journals one `query` event (`mode: "check"`) and, when a problem is loaded, a `step`
  event immediately after it with `queryId` pointing at that query.
- Repeating the exact previous attempt is not appended again, except that runs which may mutate
  data are always recorded.
- `workbench-event` fires for each newly stored event. `events()` returns stored entries newest
  first; `exportMarkdown()` renders the journal as Markdown.
- Journal events are capped at the newest 2,000 per namespace.

## Related

- [Tracking learner activity](/sql-workbench/guides/tracking-learner-activity/)
- [JavaScript methods](/sql-workbench/reference/methods/)
- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
- [Grading model](/sql-workbench/concepts/grading-model/)
