---
title: CSS custom properties
description: Complete list of --wb-* design tokens with light and dark defaults, plus motion easing overrides.
---

All visual tokens are CSS custom properties defined on the `<sql-workbench>` host. Set them on
the element or a parent to rebrand the bench. Document-level styles targeting the element win
over the component's built-in light and dark defaults.

## Color and font tokens

| Property | Light default | Dark default | Used for |
| --- | --- | --- | --- |
| `--wb-bg` | `#ffffff` | `#3b4252` | Primary surface background |
| `--wb-surface` | `#eceff4` | `#2e3440` | Secondary surface: bars, rows, inputs |
| `--wb-border` | `#e5e9f0` | `#434c5e` | Borders |
| `--wb-divider` | `#d8dee9` | `#4c566a` | Dividers and separators |
| `--wb-text` | `#4c566a` | `#aebbcf` | Body text |
| `--wb-strong` | `#3b4252` | `#d8dee9` | Emphasized text and active labels |
| `--wb-heading` | `#2e3440` | `#eceff4` | Headings and high-contrast labels |
| `--wb-muted` | `#8891a0` | `#81a1c1` | Secondary and muted text |
| `--wb-accent` | `#5e81ac` | `#81a1c1` | Accent: primary buttons, active states, links |
| `--wb-ok` | `#4a7a2e` | `#95c088` | Passed verdict, success text |
| `--wb-err` | `#bf4e5a` | `#e8a0a0` | Error text and borders |
| `--wb-err-ink` | `#8f3541` | `#f2c1c7` | Error text on error background |
| `--wb-err-bg` | `#fce4e4` | `#4b4353` | Error and verdict background |
| `--wb-mono` | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` | same | Code and editor font |
| `--wb-kw` | `#5e81ac` | `#81a1c1` | SQL keyword syntax color |
| `--wb-str` | `#a3be8c` | `#a3be8c` | SQL string syntax color |
| `--wb-num` | `#b48ead` | `#b48ead` | SQL number syntax color |
| `--wb-com` | `#8891a0` | `#94adcb` | SQL comment syntax color |

## Motion tokens

| Property | Default | Used for |
| --- | --- | --- |
| `--wb-ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Entrances and feedback |
| `--wb-ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Two-way motion |
| `--wb-ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Height reveals such as schema columns |

## Example override

```css
sql-workbench {
  --wb-bg: #24283b;
  --wb-surface: #1f2335;
  --wb-border: #414868;
  --wb-divider: #505a75;
  --wb-text: #c0caf5;
  --wb-strong: #d8dee9;
  --wb-heading: #e6edff;
  --wb-muted: #8f9bb8;
  --wb-accent: #bb9af7;
  --wb-ok: #9ece6a;
  --wb-err: #f7768e;
  --wb-err-ink: #ffd7dd;
  --wb-err-bg: #3b2b3d;
  --wb-mono: "JetBrains Mono", ui-monospace, monospace;
}
```

## Theme reflection

The component mirrors its resolved theme onto the element as `data-theme="light"` or
`data-theme="dark"`. You can scope overrides to one of them:

```css
sql-workbench[data-theme="dark"] {
  --wb-accent: #bb9af7;
}
```

This reflection is not the same as the `theme` attribute you set: `theme` is an input override,
while `data-theme` is the resolved output the component sets and removes itself.

## Related

- [Customizing appearance](/sql-workbench/guides/customizing-appearance/)
- [CSS parts](/sql-workbench/reference/css-parts/)
- [HTML attributes](/sql-workbench/reference/attributes/)
