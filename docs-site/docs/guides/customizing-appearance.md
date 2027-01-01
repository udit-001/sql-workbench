---
title: Customizing appearance
description: Match the host page theme, override SQL Workbench design tokens, and style exposed parts.
---

SQL Workbench follows the page by default and exposes a small styling surface for deliberate
rebrands.

## What you will accomplish

Choose how the bench picks light or dark mode, override its color and typography tokens, and
style selected internal elements with CSS parts.

## Prerequisites

- A working embed. See [Embedding in a website](/sql-workbench/guides/embedding/).

## Theme resolution order

The bench resolves its theme in this order:

1. An explicit `theme="light"` or `theme="dark"` attribute on the element.
2. The shared `pharos_theme` localStorage key when it holds `"light"` or `"dark"`.
3. The host document's resolved theme on `html[data-theme]`.
4. The operating system's `prefers-color-scheme`.

An embedded bench never writes the shared `pharos_theme` key. The standalone playground does,
because it owns the key, and persists its header toggle there.

The bench also follows live changes to `html[data-theme]`, OS preference changes, and a host
theme message with this exact shape:

```js
iframe.contentWindow.postMessage({ type: "theme", theme: "dark" }, window.location.origin);
```

`theme` must be `"dark"` or `"light"`. No other messages are part of the embed contract. The
component's own header toggle applies a temporary override until the host theme changes again.

## Force a theme

```html
<sql-workbench theme="dark" namespace="dark-lesson" dataset="bookshop"></sql-workbench>
```

Changing the `theme` attribute after connection applies immediately. Removing it lets the bench
follow the host again.

## Override design tokens

Override any `--wb-*` custom property on the element. Tokens set inline or in page CSS win over
the built-in light and dark defaults.

```css
sql-workbench {
  --wb-bg: #24283b;
  --wb-surface: #1f2335;
  --wb-border: #414868;
  --wb-text: #c0caf5;
  --wb-strong: #d8dee9;
  --wb-heading: #e6edff;
  --wb-accent: #bb9af7;
  --wb-mono: "JetBrains Mono", ui-monospace, monospace;
}
```

The full list, with light and dark defaults, is in
[CSS custom properties](/sql-workbench/reference/css-custom-properties/).

## Style exposed parts

Use `::part()` for layout details on the editor, buttons, panes, and status bar.

```css
sql-workbench::part(editor) {
  font-size: 0.95rem;
}

sql-workbench::part(run-button) {
  border-radius: 999px;
}

sql-workbench::part(results) {
  background: #fbfcff;
}
```

The available parts are listed in [CSS parts](/sql-workbench/reference/css-parts/).

## Expected result

- Removing `theme` makes the bench track the host page's light/dark changes.
- Token overrides change the bench palette without affecting the host page.
- Part selectors style the requested internals; everything else inside the shadow root remains
  isolated.

## Notes and limitations

- Page CSS does not reach inside the shadow root except through inherited properties, custom
  properties, and `::part()`. Descendant selectors like `sql-workbench .editor` do nothing.
- The internal header theme toggle is part of the component; in card mode the top bar is hidden,
  so the host page controls the theme.
- The playground page's site header omits the theme toggle; the bench's own header toggle is the control.

## Related

- [CSS custom properties](/sql-workbench/reference/css-custom-properties/)
- [CSS parts](/sql-workbench/reference/css-parts/)
- [Embedding in a website](/sql-workbench/guides/embedding/)
