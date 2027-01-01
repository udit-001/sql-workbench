# Export query results

A result in the Results bar can be copied or downloaded as CSV, Markdown, TSV, or JSON. Export follows the active query tab, notes truncated results, and stays out of card mode.

## Sub-features

- `export-menu` the Results-bar `Export` control (`Export · Query N` for a multi-statement script) opens a menu of CSV, Markdown, TSV, and JSON, each with Copy and Download; Escape closes it and returns focus to the toggle. The control is absent while a failed statement is active and hidden in card mode.
- `export-copy` copies the serialized result and reports `Copied <Format>` on the statusbar (or `Could not copy — clipboard blocked`); truncated results append ` (first <shown> of <total> rows)`.
- `export-download` downloads `result.<ext>` (`csv`, `md`, `tsv`, `json`) and reports `Saved <filename>`; a truncated result downloads as `result-first-<shown>-of-<total>.<ext>`.
- `export-truncation` displays at most 500 rows (`600 rows · <ms> ms · showing first 500`); exports carry the shown rows plus a truncation note or flag.

## How to get to it (user POV)

- Run a query in a full-mode bench, choose `Export` in the Results bar, then choose `Copy` or `Download` for CSV, Markdown, TSV, or JSON.
- With multiple statements, choose a query tab first; the Export label and menu follow the active tab.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.

- **Open the menu.** Open `$VERIFY_URL/standalone.html?dataset=ecommerce`, wait for boot, fill `SELECT name, region FROM customers ORDER BY name LIMIT 3;` into the `SQL query` textbox, and choose `Run query`. Wait for the statusbar to start with `3 rows`. Choose `Export` (`agent-browser find role button click --name "Export"`); `.result-export-toggle` has `aria-expanded="true"` and a full snapshot lists `menuitem` entries `Copy as CSV`, `Download as CSV`, then the same pair for `Markdown`, `TSV`, and `JSON`. Take a screenshot and ARIA snapshot of the open menu.
- **Copy a format.** Choose `Copy as JSON` (`agent-browser find role menuitem click --name "Copy as JSON"`). Wait for the statusbar to read `Copied JSON` (or `Could not copy — clipboard blocked` if the headless clipboard is denied). The menu closes and `aria-expanded` is `false`.
- **Download a format.** Open `Export` again, find the `Download as CSV` menuitem ref in a full snapshot, and save it with `.agents/skills/verify-sql-workbench/scripts/save-download.sh @<ref> "$PWD/$ART/export-results/result.csv" result.csv`. The statusbar reads `Saved result.csv`; the file contains `name,region` and the three rows (`Ada Lovelace,europe`, `Grace Hopper,north_america`, `Kwame Nkrumah,africa`).
- **Truncated result.** Fill `WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<600) SELECT x FROM n;` and choose `Run query`. Wait for the statusbar to read `600 rows · <ms> ms · showing first 500`; the table shows 500 body rows. Open `Export`, choose `Copy as Markdown`: the statusbar reads `Copied Markdown (first 500 of 600 rows)`. Open `Export` again and save `Download as JSON` with destination name `result-first-500-of-600.json`; the file has `"rowCount": 600`, `"truncated": true`, and 500 rows.
- **Active tab and card mode.** On a two-statement script the control reads `Export · Query 1`, then `Export · Query 2` after choosing tab `Query 2`; when the active tab is a failed statement the control is gone until a result tab is chosen. On the docs site's card-mode bench (`$DOCS_URL/guides/graded-exercises/`, after a Check produces a result) the control exists but its `.tabs` parent is `display: none`, so it is not reachable.
- **Proof.** Under `$ART/export-results/`, capture screenshots and ARIA snapshots of the open menu, the copy/download statusbar, and the truncated result, plus the downloaded `result.csv` and `result-first-500-of-600.json`.

## Gotchas

- Headless Chrome may allow the clipboard (`Copied JSON`) or deny it (`Could not copy — clipboard blocked`); assert the statusbar label rather than reading the OS clipboard.
- In card mode the export element mounts after a result inside a hidden `.tabs` parent; treat it as unreachable.
