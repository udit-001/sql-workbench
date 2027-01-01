# SQL Workbench docs

Astro + ReallySimpleDocs site for [SQL Workbench](https://udit-001.github.io/sql-workbench/).
It is a separate module from the component package and consumes only the public
artifacts: `sql-workbench.js`, the standalone page bundle, fixtures, and screenshots.

## Commands

Run from the repository root:

```sh
npm --prefix docs-site install   # once
npm run dev                      # http://localhost:4321/sql-workbench/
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

## Content and site wiring

- Content lives in `docs-site/docs/` (Markdown/MDX); navigation lives in
  `docs-site/docs/docs.json`.
- `astro.config.mjs` mounts ReallySimpleDocs at the `/sql-workbench/` base with
  custom `Head`, `SidebarHeader`, and `ContentHeader` components.
  `src/integrations/rsd-base.mjs` adapts RSD to that base: it strips the base
  from injected route patterns and restores it on the llms.txt link.
- `src/pages/playground.astro` hosts the standalone playground inside the site
  layout; `src/components/WorkbenchDemo.astro` embeds benches in docs pages;
  `src/layouts/PageLayout.astro` is the shared chrome for landing, 404, and
  playground.
- ReallySimpleDocs generates the search index, `/llms.txt`, `/llms-full.txt`,
  and per-page `<slug>.md` exports.
- `scripts/check-docs.mjs` at the root guards API drift, navigation, broken
  links, assets, and search/llms output.
