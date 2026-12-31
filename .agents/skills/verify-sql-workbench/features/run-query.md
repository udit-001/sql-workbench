# Run a query on a sample dataset

The standalone bench loads a bundled sample dataset, runs SQL in the browser's real SQLite engine, explains mistakes, and restores the seed data on demand.

## Sub-features

- `dataset-url` boots a dataset named by `?dataset=<slug>` without journaling a reset.
- `dataset-picker` loads a dataset from the dropdown, confirms first when there is pending work to discard, updates the URL, prefills the editor, and journals a reset.
- `query-run` runs the editor SQL from the button or Ctrl/Cmd+Enter and shows the result table and status line.
- `query-multi-statement` executes every statement in the editor and renders a compact query tab per executed statement (`Query 1`, `Query 2`, ...) with muted row-count metadata, red `Failed` status, or a running spinner; the active query's SQL header sits above its result, and the outer Results bar's Export control follows the active query tab.
- `query-error` shows a plain-language explanation with a did-you-mean, plus the verbatim SQLite message on demand.
- `query-tidy` (full mode only) reformats the editor text with **Tidy SQL** without running it, keeping an **Undo tidy** path until the next edit and explaining parse failures inline.
- `schema-browse` lists tables with row counts and columns with types; clicking a column inserts its identifier; the table header toggles collapse.
- `schema-preview` opens a modal with the table's first 100 rows and total count without running a query, journaling, or changing the editor, results, or History.
- `diagram` shows table cards with row counts and PK/FK marks plus a relationship drawing.
- `data-reset` restores the seed data after mutations and journals the reset.
- `dataset-failure` reports a malformed `?dataset=` value and a missing fixture distinctly.

## How to get to it (user POV)

- Open the standalone page, then choose a dataset in `Load a sample dataset` or pass `?dataset=<slug>`.
- Type in the `SQL query` editor and choose `Run query` (or Ctrl/Cmd+Enter). Choose `Tidy SQL` to reformat the editor without running it; choose `Undo tidy` to restore the previous text.
- Choose a table or column button in the `Tables · <dataset>` sidebar; choose the `Results` / `Diagram` / `History` tabs.
- Choose `Reset data`.
- Choose `Load sample dataset` from the empty state; it loads the bundled `ecommerce` sample through the same dataset switch as the picker.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.
- Storage is empty (baseline).

- **Open a dataset by URL.** Open `$VERIFY_URL/standalone.html?dataset=bookshop` and wait for the bench to finish booting. Run `agent-browser wait --fn '!document.querySelector("sql-workbench").shadowRoot.querySelector("#run-btn").disabled'`. The dataset chip reads `Bookshop · sample data`, the editor holds `SELECT *\nFROM authors\nLIMIT 10;`, and the statusbar reads `Ready`.
- **Load a dataset from the picker.** Open `$VERIFY_URL/standalone.html`, wait for boot, then run `agent-browser select '#dataset-picker' "Bookshop — your first queries"`. Wait for `!document.querySelector("sql-workbench").shadowRoot.querySelector("#run-btn").disabled` and `location.search === "?dataset=bookshop"`. The URL gains `?dataset=bookshop`, the editor prefills `SELECT *\nFROM authors\nLIMIT 10;`, the statusbar reads `Loaded Bookshop`, and the History tab gains a `Reset sample data bookshop` entry.
- **Run a query.** Fill `SELECT title, genre FROM books WHERE in_stock = 1 ORDER BY title LIMIT 3;` into the `SQL query` textbox, then choose `Run query`. Wait for the statusbar to start with `3 rows`. The `Query results` region contains columns `title`, `genre` and rows `A After the Archive` / `biography`, `A Before the Reformation` / `biography`, `A Distant Harbour` / `history`; the statusbar reads `3 rows · <ms> ms · showing all`.
- **Run a multi-statement script.** On `$VERIFY_URL/standalone.html?dataset=ecommerce`, fill `SELECT * FROM customers LIMIT 10;\n\nselect * from orders limit 10;` and choose `Run query`. The results region shows a `Query results` tablist with `Query 1` (muted `6 rows`) selected and `Query 2` (muted `10 rows`); the active panel header reads `SELECT * FROM customers LIMIT 10;` with muted `6 rows · <ms> ms`; the Export control in the Results bar reads `Export · Query 1`; the statusbar reads `6 rows · <ms> ms · showing all`. Click tab `Query 2`: the panel swaps to the orders table header `select * from orders limit 10;`, the Export control reads `Export · Query 2`, and the statusbar reads `10 rows · <ms> ms · showing all`. Run `INSERT INTO customers (id, name, region, signup_date) VALUES (999, 'Temp', 'x', '2026-01-01'); SELECT 1 AS x; SELECT * FROM missing;`: the active tab is `Query 3` with red `Failed` status and the error panel, `Query 2` still shows its `1 row` table, `Query 1` shows `No rows` and the no-rows note, the Export slot is empty, and the statusbar reads `Query failed — see the message above`. Click `Query 2`: the table and the `Export · Query 2` control return while the statusbar still reports the failed run.
- **Tidy SQL without running.** On `$VERIFY_URL/standalone.html?dataset=ecommerce`, fill `select name, count(id) as n from customers group by name order by n desc` into the `SQL query` textbox and choose `Tidy SQL`. The editor becomes `SELECT\n  name,\n  count(id) AS n\nFROM\n  customers\nGROUP BY\n  name\nORDER BY\n  n DESC`, the button reads `Undo tidy`, the inline note reads `Tidied SQL`, the statusbar stays `Ready`, and the History count stays empty. Choose `Undo tidy`: the editor returns to the original text, the button reads `Tidy SQL`, and the note reads `Restored your query`. Tidy again, then fill `select name from customers`: the button returns to `Tidy SQL`. Fill `SELECT\n  name\nFROM\n  customers` and choose `Tidy SQL`: the note reads `SQL is already tidy`. Fill `select * from t where a = 'x` and choose `Tidy SQL`: the text is unchanged and the note reads `Couldn't tidy SQL — check the SQL near line 1, column 27, then try again.`
- **Read an error explanation.** On `$VERIFY_URL/standalone.html?dataset=ecommerce`, fill `SELECT regon FROM customers;` and choose `Run query`. Wait for the statusbar to read `Query failed — see the message above`. The `Query results` region shows `There's no column called “regon”` and `Did you mean “region”?` with a `Show original message` button. Choose `Show original message`. The region now shows `SQLITE_ERROR: sqlite3 result code 1: no such column: regon` and the button reads `Explain this error`.
- **Mutate then reset.** Run `INSERT INTO customers (id, name, region, signup_date) VALUES (999, 'Temp', 'x', '2026-01-01');`. The statusbar reads `0 rows · <ms> ms · showing all · statement executed` and the results region reads `Statement executed — no rows to show.`. Run `SELECT COUNT(*) AS n FROM customers;` and observe `7`. Choose `Reset data`, wait for the statusbar to read `Sample data restored`, and rerun the count: it is `6`. The History tab shows `↺` `Reset sample data ecommerce`.
- **Browse the schema and diagram.** On the bookshop bench, the sidebar shows `▶ authors 28` and `▶ books 64` with column buttons such as `title TEXT`. Click a table header and its column buttons collapse; click again and they return. Focus the editor and click a column button: its column name appears in the editor at the last caret position. Choose the `Diagram` tab: `document.querySelector("sql-workbench").shadowRoot.querySelector(".bench").dataset.view` is `"diagram"`, the `Database diagram` region contains an `<svg>` and text including `customers`, `6 rows`, `PK`, `FK`.
- **Preview table rows.** On the bookshop bench, choose `Preview rows in table authors`. The dialog titled `authors` shows `28 rows` and the `id`, `name`, `country`, `birth_year` columns with a `Close` button; focus starts on `Close`. Press Escape: the dialog closes and focus returns to the `Preview rows in table authors` button while the editor, results pane, statusbar, and History count are unchanged. Run `CREATE TABLE big AS WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<120) SELECT x FROM n;`, wait for the schema to list `big 120`, choose `Preview rows in table big`: the dialog shows `First 100 of 120 rows` and 100 body rows.
- **Malformed dataset param.** Open `$VERIFY_URL/standalone.html?dataset=Bad%20Name` and wait for boot. The page status `#dataset-note` is visible and reads `Ignored ?dataset=Bad Name — a dataset name is lowercase with hyphens, like "bookshop". Pick one from the dropdown.` The bench boots empty: sidebar reads `Tables · Empty` and `No tables yet — run some CREATE TABLE statements.`.
- **Missing fixture.** Open `$VERIFY_URL/standalone.html?dataset=no-such-fixture` and wait for the statusbar to read `Setup failed`. The results region reads `The dataset "no-such-fixture" didn't load — nothing was served at fixtures/no-such-fixture.json. Check that the dataset is installed there, then reload the page.`
- **Proof.** Save a screenshot (`$PWD/$ART/run-query/<step>.png`) and ARIA snapshot (`$ART/run-query/<step>.aria.txt`) for the successful query, the error explanation (before and after `Show original message`), the diagram, and the reset.

## Gotchas

- Raw CSS selectors do not reach the shadow root; `textarea[aria-label="SQL query"]` finds nothing. Use snapshot refs or `find role ... --name "SQL query"`.
- Loading a dataset from the picker journals `Reset sample data <fixture>`; booting with `?dataset=` does not. Do not assume history counts start at zero queries. Switching from a modified bench or one with imported tables opens a confirmation dialog; cancelling reverts the picker to the current dataset. Loading a fresh dataset discards imported tables and never replays them across datasets; Reset keeps the current dataset's matching saved imports.
- Statements that return no rows (INSERT, UPDATE, CREATE) still succeed, with status `0 rows · <ms> ms · showing all · statement executed` and the results text `Statement executed — no rows to show.`.
- The boot prefill is `SELECT *\nFROM <first table>\nLIMIT 10;` in schema order: bookshop's first table is `authors`, ecommerce's is `customers`. Choosing `Load sample dataset` in the empty state loads `ecommerce`, sets `?dataset=ecommerce`, shows `E-commerce · sample data`, and journals `Reset sample data ecommerce`. The picker's empty option is labeled `No sample data`.
- The millisecond field in the statusbar varies per run; assert on the stable parts (`3 rows`, `showing all`, `statement executed`).
- A `?dataset=` value with uppercase, spaces, or punctuation is refused before the bench boots (empty bench plus `#dataset-note`); a well-formed slug with no fixture file boots the bench but fails dataset load (`Setup failed` in the results pane).
- The diagram pane draws after its tab becomes visible; read it after choosing the `Diagram` tab, not while it is hidden.
