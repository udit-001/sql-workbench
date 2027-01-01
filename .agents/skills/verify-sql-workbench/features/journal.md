# Keep a run journal

Every bench records its runs, resets, imports, and graded attempts in a History tab, keeps them across reloads in the browser, and exports them as Markdown.

## Sub-features

- `history-list` lists journaled events newest-first with a status glyph, the event text, and a relative time (an absolute local timestamp for events older than an hour); a failed query's row appends `→ <verbatim error>`; the tab shows the count when there is at least one event.
- `history-dedupe` repeating the immediately previous identical attempt records no new event.
- `history-persist` restores the list after a reload from browser storage, scoped by the bench's `namespace`.
- `history-empty` shows `No runs yet — press Ctrl+Enter to run a query.` and disables `↓ Export Markdown` (title `No runs to export yet`) until there is an event; the tab label then has no count.
- `export-markdown` downloads `sql-practice-<date>.md` (UTC filename date) containing the journal in Markdown with day sections and fenced SQL; the header timestamp is local.

## How to get to it (user POV)

- Choose the `History` tab in a full-mode bench (`History (<n>)`).
- Choose `Export Markdown` inside the History pane.
- Produce events by running a query, resetting data, importing or removing a CSV, or checking a graded problem.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.
- Baseline storage is empty.

- **Empty state.** Open `$VERIFY_URL/standalone.html?dataset=bookshop`, wait for boot, and choose the `History` tab. The tab label reads `History` (no count), the pane shows `No runs yet — press Ctrl+Enter to run a query.`, and `↓ Export Markdown` is disabled with title `No runs to export yet`.
- **Record a run.** Choose the `Results` tab, fill `SELECT COUNT(*) AS n FROM books;` into the `SQL query` textbox, and choose `Run query`. Wait for the statusbar to start with `1 row`. (Booting with `?dataset=` records no reset event, so the journal now holds exactly one event.)
- **Read the journal list.** Choose the `History` tab (`agent-browser find role tab click --name "History"`). The `Run history` region shows `✓`, `SELECT COUNT(*) AS n FROM books;`, and a meta line matching `just now · 1 row · <ms> ms`; the tab reads `History (1)` and the empty note is hidden. Capture a screenshot and ARIA snapshot.
- **Export Markdown.** Take a snapshot (`agent-browser snapshot -i`) and find the `↓ Export Markdown` button ref, then save it with `.agents/skills/verify-sql-workbench/scripts/save-download.sh @<ref> "$PWD/$ART/journal/export.md" export.md`. The saved file starts with `# SQL practice — exported <date>` and contains a fenced `sql` block with `SELECT COUNT(*) AS n FROM books;`. Read the file to confirm.
- **Prove persistence.** Run `agent-browser reload`, wait for boot, and choose the `History` tab again. The same query entry and `History (1)` count are present.
- **Record a reset.** After the read-only query, `Reset data` is disabled with title `Data is already fresh — nothing to restore`. Run a mutating statement first: fill `DELETE FROM books WHERE id = -1;` and choose `Run query` (status `0 rows · <ms> ms · showing all · statement executed`); the journal count becomes `History (2)` and `Reset data` is enabled. Choose `Reset data`, wait for the statusbar to read `Sample data restored`: the journal gains `↺` `Reset sample data bookshop` and the tab count becomes `History (3)`.
- **Deduplication.** On the `Results` tab, fill `SELECT 1 AS x;` and choose `Run query`; the journal gains one event (`History (4)`). Choose `Run query` again with the same text and unchanged data: the count stays `History (4)`.
- **Proof.** Under `$ART/journal/`, keep the downloaded `export.md`, screenshots and ARIA snapshots of the list before and after reload, and the list after a reset.

## Gotchas

- Booting from `?dataset=` records no reset event. Loading a dataset from the picker or choosing `Reset data` records a `Reset sample data <fixture>` event; `Reset data` stays disabled (`title="Data is already fresh — nothing to restore"`) until a statement dirties the data, so a SELECT-only session cannot add a reset event.
- The downloaded filename uses the UTC date (`sql-practice-YYYY-MM-DD.md`) while the Markdown header/day sections use local time, so the two dates can differ near midnight.
- Relative times (`just now`, `N s ago`) and `<ms>` numbers change between runs; assert on the event text, glyph, row count, and tab count.
