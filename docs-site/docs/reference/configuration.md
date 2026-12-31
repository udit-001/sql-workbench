---
title: Configuration
description: One-page reference for configuration surfaces, data shapes, theme precedence, URL parameters, and storage keys.
---

This page brings the configuration surfaces together. Detailed pages are linked for each area.

## Configuration surfaces

| Need | Surface | Reference |
| --- | --- | --- |
| Boot options, problem prompt, starter query | HTML attributes and child text | [HTML attributes](/sql-workbench/reference/attributes/) |
| Runtime actions, problem navigation, dataset switching | Element methods | [JavaScript methods](/sql-workbench/reference/methods/) |
| Observe runs, grades, imports, resets, table count | DOM events | [Events](/sql-workbench/reference/events/) |
| Rebrand colors, fonts, motion | `--wb-*` custom properties | [CSS custom properties](/sql-workbench/reference/css-custom-properties/) |
| Style internals | `::part()` | [CSS parts](/sql-workbench/reference/css-parts/) |
| Dataset selection and fixture data | `dataset` attribute + fixture JSON | [Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/) |
| Standalone dataset preselection | `?dataset=` URL parameter | [Loading datasets](/sql-workbench/guides/loading-datasets/) |
| Shared host theme | `html[data-theme]`, `pharos_theme`, theme message | [Customizing appearance](/sql-workbench/guides/customizing-appearance/) |

There are no other public configuration objects. The component does not export a React wrapper,
plugin, or JavaScript constructor; configure the element and interact with it through the
element interface.

## Element configuration example

```html title="lesson.html"
<script type="module"
        src="https://cdn.jsdelivr.net/gh/udit-001/sql-workbench@v0.9.0/dist/sql-workbench.js"></script>

<sql-workbench
  id="exercise"
  namespace="lesson-4"
  dataset="/datasets/ecommerce.json"
  mode="card"
  label="Orders per region"
  concept="group-by"
  test='[["africa",2],["europe",4],["middle_east",1],["north_america",2],["south_asia",1]]'
  sql="SELECT "
  style="display:block;height:420px"
>
  Count the orders per customer region.
</sql-workbench>

<script>
  const bench = document.getElementById("exercise");

  bench.addEventListener("workbench-event", (event) => {
    if (event.detail.type === "step") {
      console.log("graded:", event.detail.outcome);
    }
  });
</script>
```

## Fixture JSON shape

```json
{
  "id": "my-dataset",
  "kind": "sqlite-dataset",
  "version": 1,
  "title": "My dataset",
  "description": "Optional short description.",
  "reset": {
    "sql": "CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT);\nINSERT INTO items (name) VALUES ('one');"
  }
}
```

Required fields: `id` (matching the reference), `kind` (`"sqlite-dataset"`), `version` (`1`),
`title`, and `reset.sql`. `description` is optional. `encoding` is rejected so seeds stay readable
SQL.

## Problem and test shapes

```ts
interface Problem {
  title?: string;
  concept?: string;
  prompt?: string;
  starter?: string;
  test: Expectation;
}

interface Expectation {
  rows: (string | number | bigint | Uint8Array | null)[][];
  columns?: string[];
  order?: boolean;
  error?: string;
}
```

The `test` HTML attribute accepts only a JSON array of rows. Use `setProblem()` for `columns`,
`order`, and `error`.

## Theme precedence

1. `theme` attribute on the element (`"light"` or `"dark"`).
2. `pharos_theme` localStorage value (`"light"` or `"dark"`).
3. `html[data-theme]` on the host document.
4. `prefers-color-scheme`.

The bench also follows live `html[data-theme]` mutations, OS changes, and postMessage
`{ type: "theme", theme: "light" | "dark" }` from the embedding host. Embedded benches never
write `pharos_theme`.

## URL parameters

Only the standalone page consumes a URL parameter:

| Parameter | Accepted | Behavior |
| --- | --- | --- |
| `?dataset=<slug>` | Bare slug: lowercase letters, digits, hyphens | Loads the bundled fixture at boot and syncs the picker. |
| `?fixture=<slug>` | Same as `dataset` | Legacy alias. Prefer `?dataset=`. |

Other values are ignored with a visible note on the standalone page. Host-owned paths and URLs go
in the element's `dataset` attribute.

## Storage keys

| Store | Key | Value |
| --- | --- | --- |
| IndexedDB `sqlwb:<namespace>` | `sqlwb:journal-events` | Journal events (max 2,000) |
| IndexedDB `sqlwb:<namespace>` | `sqlwb:editor-draft` | `{ sql, baseline }` |
| IndexedDB `sqlwb:<namespace>` | `sqlwb:csv-tables` | `{ datasetId, tables }` |
| localStorage | `pharos_theme` | Host theme mode; written by standalone only |

Default namespace is `sql-workbench`. Storage is origin-scoped and falls back to memory when
IndexedDB is unavailable.

## Related

- [Installation](/sql-workbench/getting-started/installation/)
- [Basic configuration](/sql-workbench/getting-started/configuration/)
- [HTML attributes](/sql-workbench/reference/attributes/)
- [JavaScript methods](/sql-workbench/reference/methods/)
- [Events](/sql-workbench/reference/events/)
