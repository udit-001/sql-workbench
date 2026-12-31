---
title: CSS parts
description: The nine CSS parts exposed for ::part() styling on sql-workbench.
---

The component exposes selected internal elements with the `part` attribute. Style them from the
host page with `sql-workbench::part(name)`.

## Parts

| Part | Element | Appears in | Notes |
| --- | --- | --- | --- |
| `schema` | `<aside>` schema panel | Full mode | Hidden in card mode and on narrow screens unless the Schema view is active. |
| `editor` | `<textarea>` SQL editor | Full and card | Visible in the Query view on narrow screens. |
| `run-button` | **Run query** button | Full and card | — |
| `check-button` | **Check answer** button | Full and card | Present when a problem is loaded; hidden otherwise. |
| `reset-button` | **Reset data** button | Full and card | Disabled while data is fresh. |
| `results` | Results `<section>` | Full and card | Contains the results table or message; gets `aria-live="polite"`. |
| `diagram` | Diagram `<section>` | Full mode | Contains the foreign-key diagram SVG. |
| `history` | History `<section>` | Full mode | Contains the journal list and export control. |
| `statusbar` | Status `<footer>` | Full mode | Live status line. |

Card mode hides `schema`, `diagram`, `history`, and `statusbar` with `display: none`. The parts
still exist in the shadow root; styling them has no visible effect while hidden.

## Examples

```css
sql-workbench::part(editor) {
  font-size: 0.95rem;
  line-height: 1.55;
}

sql-workbench::part(run-button) {
  border-radius: 999px;
  padding-inline: 1rem;
}

sql-workbench::part(results) {
  background: #fbfcff;
  color: #1f2937;
}

sql-workbench::part(statusbar) {
  font-size: 0.78rem;
  letter-spacing: 0.01em;
}
```

Parts can also be combined with state selectors on the host element:

```css
sql-workbench[mode="card"]::part(editor) {
  font-size: 0.9rem;
}
```

## Notes and limitations

- CSS parts expose only the listed element itself. Descendant selectors such as
  `sql-workbench::part(results) table` are not supported by `::part()`.
- `::part()` cannot target elements that are not part of the component's stable surface; use
  custom properties for colors and typography.
- Host page styles outside `::part()` and custom properties do not enter the shadow root.
- Card mode is controlled by the `mode` attribute on the host element. The internal wrapper's
  `data-mode` marker is not part of the host styling surface; select
  `sql-workbench[mode="card"]` instead.
- CSS parts work in all modern browsers; older browsers ignore `::part()`.

## Related

- [Customizing appearance](/sql-workbench/guides/customizing-appearance/)
- [CSS custom properties](/sql-workbench/reference/css-custom-properties/)
- [HTML attributes](/sql-workbench/reference/attributes/)
- [Data isolation](/sql-workbench/concepts/data-isolation/)
