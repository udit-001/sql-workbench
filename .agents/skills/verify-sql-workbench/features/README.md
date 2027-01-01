# sql-workbench verification map

This directory is the maintained source for verifying the user-facing behavior of sql-workbench. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch the servers and set `VERIFY_URL`, `DOCS_URL`, `ART`, `AGENT_BROWSER_SESSION` as in the skill's Launch section; `scripts/doctor.mjs` passes.
- Every run uses its own dev-server ports (standalone 4310, docs 4331) and its own agent-browser session. The session is a fresh browser profile, so localStorage and IndexedDB start empty.
- `$DOCS_URL` is the ReallySimpleDocs docs site (`docs-site/`, Astro, base `/sql-workbench/`) served by `npm run docs:dev`; its landing and docs pages embed workbench demos and its `/playground/` route hosts the standalone playground inside the site layout; both fetch `/sql-workbench/fixtures/<slug>.json`. `/sql-workbench/standalone.html` redirects to `/playground/`. The root Vite `index.html` + `src/docs.ts` on `$VERIFY_URL` is legacy; `$VERIFY_URL/standalone.html` is the dev standalone page used by the standalone recipes.
- Default seed fixtures from `public/fixtures/` (the app fetch resolves relative to the page root):
  - `bookshop`: tables `authors` (28 rows) and `books` (64 rows).
  - `ecommerce`: tables `customers` (6), `products` (4), `orders` (10), `order_items` (12).
  - Also available: `bike-rentals`, `food-delivery`, `chinook`.
- Each bench instance keeps its own journal, imported tables, and editor draft under its `namespace` attribute (standalone uses the default namespace; docs-page benches use `docs-<page-key>-<name>`). Imported tables belong only to the currently loaded dataset: reloading or resetting the same dataset restores them, while switching datasets or clearing to no sample data discards them after confirmation and never replays them across datasets.
- Drive only an instance this run started.

## Driving conventions

- Start from the baseline state unless a recipe's Preconditions say otherwise.
- Commands are literal; keep quoted accessible names and flags unchanged.
- Follow the driving mechanics in the skill's Drive section (scoping, refs, `find role`, waits, shadow state, `fill`).

## Proof and skip reporting

- Capture the action and the resulting state. For a run, record the query text, the results table, and the statusbar text.
- UI proof is an ARIA snapshot plus a screenshot with the bench identity visible. Put proof under `.pi/verify/runs/<run-id>/<feature>/`, named by feature id and step.
- Check side effects on a second user-facing view: reload for IndexedDB persistence, read a downloaded file, or read URL, localStorage, and DOM attributes.
- Record the feature ID and the entry point used with every artifact.
- Report an unreachable path with the attempted command and the unmet precondition. A skipped entry point is not verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with agent-browser` starts with `Preconditions:` and uses labeled bullets that pair each user action with exact commands and an observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Run a query on a sample dataset](./run-query.md) covers loading datasets, running SQL, error help, schema browsing, the diagram, reset, and invalid dataset URLs.
- [Grade a learner attempt](./graded-problem.md) covers problem prompts, exploratory Run vs graded Check, verdicts, and attempt journaling via a full-mode host bench.
- [Import a CSV](./import-csv.md) covers the import dialog, preview, importing, querying, persistence, and removing an imported table.
- [Keep a run journal](./journal.md) covers the History tab, event entries, persistence, and Markdown export.
- [Export query results](./export-results.md) covers the Results-bar Export menu, copy/download formats, truncation notes and filenames, and card-mode hiding.
- [Remember an unfinished editor draft](./editor-draft.md) covers restoring an unfinished query after reload, clearing it at the prefill baseline, and per-dataset/namespace scoping.
- [Docs site, embedded benches, and theme](./docs-embed.md) covers the ReallySimpleDocs landing and docs pages, embedded demos, the `/playground/` route and legacy redirect, sidebar/mobile nav, theme toggle and bench sync, copy controls, page actions, search, and the embed theme relay.
