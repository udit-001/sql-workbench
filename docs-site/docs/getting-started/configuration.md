---
title: Basic configuration
description: Choose a dataset, set a namespace, prefill the editor, or add a graded problem with HTML attributes.
---

Most pages need only a few attributes. Configure the component on the `<sql-workbench>` element;
methods handle changes after it connects.

## Common attributes

```html
<sql-workbench
  namespace="lesson-3"
  dataset="bookshop"
  theme="light"
  sql="SELECT title FROM books LIMIT 5;"
  autofocus
  style="display:block;height:560px"
></sql-workbench>
```

| Goal | Attribute | Example |
| --- | --- | --- |
| Load sample or custom data | `dataset` | `dataset="ecommerce"` |
| Keep state separate per lesson | `namespace` | `namespace="lesson-3"` |
| Follow the host theme or force one | omit `theme` or set `theme` | `theme="dark"` |
| Start the editor with a query | `sql` | `sql="SELECT 1;"` |
| Start empty without a dataset | omit `dataset` | — |
| Focus the editor after boot | `autofocus` | `autofocus` |
| Grade an exercise | `test`, `label`, `concept` | see below |

[HTML attributes](/sql-workbench/reference/attributes/) documents every attribute, including the deprecated
`db` and `fixture` aliases.

## Load a dataset or start empty

With `dataset="ecommerce"`, the bench fetches `fixtures/ecommerce.json` and seeds the tables.
Without `dataset`, it starts with an empty database and shows a **Load sample dataset** button
that loads the bundled E-commerce sample.

```html
<sql-workbench namespace="scratch" style="display:block;height:480px"></sql-workbench>
```

You can also load a fixture from a host-owned location:

```html
<sql-workbench dataset="/datasets/books.json"></sql-workbench>
```

See [Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/) for the JSON shape.

## Keep state separate

The `namespace` attribute isolates the journal, imported CSV tables, and editor draft in browser
storage. Use a different namespace for each lesson, exercise, or embedded bench that should not
share state.

```html
<sql-workbench namespace="unit-2-intro"></sql-workbench>
<sql-workbench namespace="unit-2-joins"></sql-workbench>
```

If omitted, instances share the default namespace `sql-workbench`.

## Prefill or grade an exercise

A `sql` attribute sets the editor's starter text. When a dataset is loaded and `sql` is absent,
the bench uses its dataset-derived starter query (`SELECT * FROM <table> LIMIT 10;`). Calling
`setProblem()` with a problem that omits `starter` clears the editor for recall practice.

```html
<sql-workbench
  namespace="practice-like"
  dataset="bookshop"
  label="Titles starting with The"
  concept="like-pattern"
  test='[["The Pragmatic Programmer"]]'
  sql="SELECT title FROM books WHERE title LIKE '%';"
>
  Find every book whose title starts with "The".
</sql-workbench>
```

The child text is the prompt shown above the editor. When a `test` is present, **Check answer**
appears. Run explores without grading; Check grades the result against the original seed data.
See [Creating graded exercises](/sql-workbench/guides/graded-exercises/).

## Change settings after boot

`mode` and `theme` react live to attribute changes. Other attributes are read when the element
connects; use the JavaScript methods for later changes.

```js
const bench = document.querySelector("sql-workbench");

bench.setAttribute("theme", "dark");      // applies immediately
await bench.setDataset("bookshop");       // switch after confirmation
bench.setProblem({                         // swap the graded problem
  title: "Orders per region",
  concept: "group-by",
  prompt: "Count orders per customer region.",
  test: { rows: [["africa", 2], ["europe", 4]] },
});
```

See [JavaScript methods](/sql-workbench/reference/methods/) for the complete API.

## Related

- [HTML attributes](/sql-workbench/reference/attributes/)
- [Configuration reference](/sql-workbench/reference/configuration/)
- [Customizing appearance](/sql-workbench/guides/customizing-appearance/)
