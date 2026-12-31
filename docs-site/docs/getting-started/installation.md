---
title: Installation
description: Add the single-file SQL Workbench component to a page with a pinned CDN build or a self-hosted copy.
---


SQL Workbench is distributed as one ES module, `sql-workbench.js`. There is no build plugin,
framework wrapper, or runtime dependency to install. Choose a pinned CDN URL or download the file
and serve it yourself.

## Prerequisites

- A modern browser with WebAssembly and ES modules enabled.
- A page served over `http://` or `https://` (localhost is fine). Opening a page from `file://`
  usually blocks module loading and fixture fetches.
- A container element with an explicit height. The bench fills its host element.

## Option 1: Load from jsDelivr

Add the module script and the `<sql-workbench>` element to your HTML.

```html title="index.html"
<script type="module"
        src="https://cdn.jsdelivr.net/gh/udit-001/sql-workbench@v0.9.0/dist/sql-workbench.js"></script>

<sql-workbench
  namespace="my-app"
  dataset="ecommerce"
  style="display:block;height:560px"
></sql-workbench>
```

Pin a release tag such as `v0.9.0` so your page does not change when a new release ships. Current
and previous artifacts are listed on
[GitHub Releases](https://github.com/udit-001/sql-workbench/releases).

The script registers the `<sql-workbench>` custom element. It can be placed in `<head>` or before
the closing `</body>` tag; module scripts are deferred automatically.

## Option 2: Self-host the component

Download `sql-workbench.js` from the latest release and serve it from your own origin.

```html title="index.html"
<script type="module" src="/assets/sql-workbench.js"></script>

<sql-workbench
  namespace="lesson-1"
  dataset="bookshop"
  style="display:block;height:560px"
></sql-workbench>
```

Self-hosting gives you control over caching, CSP, and release timing. The file is about 1.5 MB
(roughly 620 KB gzipped) and includes SQLite, its worker, and the component styles.

## Copy a dataset

If you use `dataset="<slug>"`, the component fetches `fixtures/<slug>.json` relative to the page
URL. Copy the sample files from `public/fixtures/` in the repository into a `fixtures/` directory
next to your page, or load a dataset from an explicit path or URL.

```html
<sql-workbench dataset="/data/my-dataset.json"></sql-workbench>
```

The fixture's `id` must match the filename stem (`my-dataset` in this example). See
[Loading datasets](/sql-workbench/guides/loading-datasets/) for the fixture format.

## Verify the install

Save this complete page and open it over HTTP. You should see the bench with the E-commerce
dataset loaded, the schema panel on the left, and a starter query in the editor.

```html title="index.html"
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SQL Workbench test</title>
    <script type="module"
            src="https://cdn.jsdelivr.net/gh/udit-001/sql-workbench@v0.9.0/dist/sql-workbench.js"></script>
  </head>
  <body>
    <sql-workbench
      namespace="install-test"
      dataset="ecommerce"
      style="display:block;height:560px"
    ></sql-workbench>
  </body>
</html>
```

Press **Ctrl+Enter** (or **Cmd+Enter** on macOS) to run the starter query. Results should appear
under the editor.

> [!NOTE]
> The standalone playground is also available at
> [udit-001.github.io/sql-workbench/standalone.html](https://udit-001.github.io/sql-workbench/standalone.html)
> if you want to try the full environment before embedding the component.

## Next steps

- [Your first workbench](/sql-workbench/getting-started/first-workbench/)
- [Basic configuration](/sql-workbench/getting-started/configuration/)
- [Embedding in a website](/sql-workbench/guides/embedding/)
