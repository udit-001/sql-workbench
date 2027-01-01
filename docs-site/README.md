# SQL Workbench docs

Astro + ReallySimpleDocs site for [SQL Workbench](https://udit-001.github.io/sql-workbench/).
It is a separate module from the component package and consumes only the public
artifacts: `sql-workbench.js`, the standalone page bundle, fixtures, and screenshots.

## Commands

Run from the repository root:

```sh
npm --prefix docs-site install   # once
npm run docs:dev                 # http://localhost:4321/sql-workbench/
npm run docs:build               # build docs-site/dist + synced public assets
```

The full Pages site assembly (component + standalone + docs + search + llms files)
is:

```sh
npm run build:docs
```

`npm run build:docs` expects `dist/sql-workbench.js` to exist and
`docs-site/node_modules` to be installed. In CI, `pages.yml` downloads the latest
released `sql-workbench.js` before running it.

## Asset sync

`scripts/prepare-docs-assets.mjs` is the only seam between the component package
and these docs. It builds the standalone bundle, then copies `sql-workbench.js`,
`standalone.js`, `fixtures/`, `og-image.png`, and screenshots into
`docs-site/public/`, and writes a redirect `standalone.html` to the `/playground/`
Astro page (generated files are gitignored). The playground route lives at
`src/pages/playground.astro` and loads `standalone.js`. Docs code never imports
from `src/`.

## Content and plugins

- Content lives in `src/content/docs/`.
- `starlight-llms-txt` publishes `/llms.txt`, `/llms-full.txt`, and
  `/llms-small.txt`.
- `starlight-llm-actions` adds the Page Actions dropdown and per-page
  `/<slug>.md` routes with `renderMarkdown: "simple"` and `linkAlternate: true`.
- `src/plugins/base-links.mjs` prefixes root-relative Markdown links with the
  `/sql-workbench/` base path.
- `scripts/check-docs.mjs` at the root guards API drift, broken links, assets,
  and search/llms output.
