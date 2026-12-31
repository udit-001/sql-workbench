---
title: HTML attributes
description: Every HTML attribute accepted by the sql-workbench custom element, with types, defaults, and reactivity.
---

Attributes configure the component at mount, with two exceptions that react live. Attributes are
read from the `<sql-workbench>` element; the element name is fixed.

## Attributes

| Attribute | Type | Default | Required | Accepted values | Reactivity | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | string | full mode | No | `"card"` | Live | Compact drill layout. Any value other than `card` uses full mode. |
| `theme` | string | follows host | No | `"light"` \| `"dark"` | Live | Forced theme. Removing the attribute returns to following the host. |
| `namespace` | string | `"sql-workbench"` | No | Any string | Connect only | Storage namespace for journal, draft, and imported CSV tables. |
| `dataset` | string | none (empty DB) | No | Bare slug, root-relative path, or absolute URL | Connect only | Fixture to load at boot. Deprecated alias: `fixture`. |
| `sql` | string | dataset-derived starter | No | SQL text | Connect only | Boot-time editor prefill. Not journaled. |
| `test` | string (JSON) | none | No | JSON array of arrays, e.g. `'[["a",1]]'` | Connect only | Expected rows for a graded problem slot. Enables **Check answer**. |
| `concept` | string | none | No | Any free-form string | Connect only | Grouping tag carried on `step` journal events. |
| `label` | string | none | No | Short title | Connect only | Problem title used in journal events and history labels. |
| `autofocus` | boolean presence | `false` | No | Present or absent | Connect only | Focus editor after boot if the page still has focus on `body`. |

The element's child text is the problem prompt when a problem is loaded. It is trimmed; without
JavaScript it remains visible in the markup. Native global attributes such as `id`, `class`, and
`style` work as usual.

## Examples

### Minimal full-mode embed

```html
<sql-workbench
  namespace="my-app"
  dataset="bookshop"
  style="display:block;height:560px"
></sql-workbench>
```

### Graded card drill with prompt

```html
<sql-workbench
  namespace="lesson-3"
  dataset="/fixtures/ecommerce.json"
  mode="card"
  concept="group-by"
  label="Orders per region"
  test='[["africa",2],["europe",4],["middle_east",1],["north_america",2],["south_asia",1]]'
  style="display:block;height:380px"
>
  Count the orders per customer region.
</sql-workbench>
```

### Empty start with autofocus

```html
<sql-workbench namespace="scratch" autofocus style="display:block;height:520px"></sql-workbench>
```

## Attribute notes

- **`dataset` aliases:** `fixture` is a deprecated alias from the v0.2 API; when both are present,
  `dataset` wins. Use `dataset`.
- **`namespace` alias:** `db` is a deprecated alias for `namespace`; use `namespace`.
- **`label` vs `title`:** `title` is the native HTML tooltip attribute. The problem title for
  journals is `label`.
- **`test` parsing:** the attribute must be valid JSON whose top level is an array of row arrays.
  A malformed value shows a boot error naming the `test` attribute. The attribute supports
  `rows` only; use `setProblem()` for `columns`, `order`, or `error`.
- **`sql` reactivity:** changing `sql` after connect does not replace the editor content. Use
  `run()` to place SQL and execute it, or call `setProblem()` to replace the slot.
- **`dataset` reactivity:** changing `dataset` after connect does not load the new fixture. Use
  `setDataset()` or `clearDataset()`.
- **`namespace` changes:** remount the element (for example, replace it in the DOM) to switch
  namespaces. Each connected element opens its storage once.
- **`mode` changes:** setting `mode="card"` after connect applies immediately; removing it restores
  full mode.
- **`theme` changes:** setting or removing the attribute calls the theme controller live.

## Related

- [JavaScript methods](/sql-workbench/reference/methods/)
- [Configuration](/sql-workbench/reference/configuration/)
- [HTML attributes guide examples](/sql-workbench/guides/embedding/)
- [Customizing appearance](/sql-workbench/guides/customizing-appearance/)
