# Import a CSV

A user brings a CSV file into the bench as a queryable table, sees a parse preview before confirming, and can query, reload, and remove the imported table. Imported tables belong only to the currently loaded dataset.

## Sub-features

- `import-open` opens the `Import CSV` dialog with file metadata, a preview table, a derived table name, delimiter, and header-row options; Escape or an overlay click closes it.
- `import-confirm` creates the table, reports the imported row count, and adds the table to the flat alphabetical schema sidebar with a `yours` badge (title `<filename> · saved in this browser`).
- `import-query` queries the imported table like any dataset table.
- `import-persist` restores imported tables across reloads of the same dataset from browser storage.
- `import-remove` removes an imported table and its saved CSV after an inline confirmation.
- `import-cancel` closes the dialog without creating a table.

## How to get to it (user POV)

- Choose `↑ Import CSV` in the bench header, or drop a file anywhere on the bench.
- In the `Import CSV` dialog choose `Import <N> row(s)` (`Import 1 row`, `Import 3 rows`) or `Cancel`; edit `Table name`, `Delimiter`, and `First row holds column names`.
- Query the table by its name in the editor.
- In the schema sidebar choose `Remove table <name>` next to the `yours` badge, then confirm `Remove` or `Cancel`.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.
- Open `$VERIFY_URL/standalone.html?dataset=ecommerce` and wait for the bench to finish booting.

- **Drop a CSV to open the dialog.** The native file chooser opened by the `↑ Import CSV` button cannot be answered by agent-browser, so drive the real drop handler with a DataTransfer event:

  ```sh
  cat <<'EOF' | agent-browser eval --stdin
  (() => {
    const bench = document.querySelector("sql-workbench").shadowRoot.querySelector(".bench");
    const dt = new DataTransfer();
    dt.items.add(new File(["name,score\nAda,10\nGrace,12\nLinus,14\n"], "scores.csv", { type: "text/csv" }));
    for (const type of ["dragenter", "dragover", "drop"]) {
      bench.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    }
    return "dispatched";
  })()
  EOF
  ```

  Wait for the `Import CSV` modal to appear (the `Import CSV` heading and the `Import 3 rows` button in a snapshot). The dialog shows `scores.csv · 0.0 kB · 3 rows × 2 columns detected`, a preview table with header `name`, `score` and rows `Ada 10`, `Grace 12`, `Linus 14`, `Table name` prefilled `scores`, `Delimiter` set to `comma ( , )`, `First row holds column names` checked, and the action button labeled `Import 3 rows`.
- **Confirm the import.** Choose `Import 3 rows`. Wait for the statusbar to read `Imported 3 rows into scores`. The dialog closes, the sidebar gains `scores` with a `yours` badge and count `3`, and the History tab gains `Imported CSV scores (3 rows)`.
- **Query the imported table.** Fill `SELECT name, score FROM scores ORDER BY score DESC;` into the `SQL query` textbox and choose `Run query`. Wait for the statusbar to start with `3 rows` (`3 rows · <ms> ms · showing all`). The results table shows `Linus 14`, `Grace 12`, `Ada 10`.
- **Prove persistence across reload.** Run `agent-browser reload`, wait for boot, and inspect the sidebar: `scores` still appears with the `yours` badge and count `3`. Query it again and observe the same three rows. (The editor draft may also restore the query, so the boot statusbar can read `Restored your unfinished query`.)
- **Remove the imported table.** Choose `Remove table scores` (`find role button click --name "Remove table scores"`). A group `Remove table scores` shows `Remove scores and its saved CSV?` with `Remove` and `Cancel` buttons. Choose the confirm `Remove` button using its snapshot ref (an unscoped `find role button click --name "Remove"` can miss it because `Remove table scores` also matches). Wait for the statusbar to read `Removed scores`; the sidebar no longer lists `scores`; the History tab gains `−` `Removed imported table scores`; the results pane clears so no stale rows remain. With E-commerce still loaded the empty state stays hidden; on a database that now has no tables, the Get started state fills the Results area instead of appearing under old rows.
- **Cancel an import.** Drop the same CSV again, then choose `Cancel` in the dialog. The dialog closes, no `scores` table appears, and the statusbar keeps its previous text.
- **Confirm a dataset switch.** Import the CSV again, then choose `Bookshop — your first queries` in `#dataset-picker`. A `Switch to Bookshop?` dialog shows `Imported table "scores" will be discarded.` (plus `The SQL in the editor will be discarded.` when the editor differs from its prefill) with `Cancel` and `Discard and switch`. `Cancel` keeps `ecommerce` and `scores`; `Discard and switch` loads Bookshop with no `scores` and statusbar `Loaded Bookshop`.
- **Proof.** Under `$ART/import-csv/`, capture screenshots (`$PWD/$ART/import-csv/<step>.png`) and ARIA snapshots (`$ART/import-csv/<step>.aria.txt`) of the dialog preview, the imported table query result, the schema sidebar after reload, and the `Removed scores` state.

## Gotchas

- The `↑ Import CSV` click opens a browser-native file chooser whose input is created detached and not left in the DOM; agent-browser cannot attach to it. The drop path above exercises the real drop handler, modal, CSV worker parse, and engine import; report the native file-picker path as unverified by this harness instead of claiming it. The drop is a synthetic DataTransfer containing a real `File`, and it queues any dropped file; only the native picker filters to `.csv`/text and accepts multiple files (with a `Cancel all` action when several are queued).
- Dispatch the drop on `.bench` inside the shadow root (the mounted wrapper listens for drag events), not on the `sql-workbench` host element.
- The editor prefill is three lines (`SELECT *\nFROM <table>\nLIMIT 10;`) and only happens when the editor is empty. With a dataset loaded, the dataset's starter query stays in place after an import.
- The status line always says `rows` (`Imported 1 rows into scores`).
- On reload the restored table shows the `yours` badge; check it from a fresh snapshot because the schema list re-renders.
- Switching datasets (or clearing to no sample data) with imported tables, data changes, or edited SQL asks for confirmation first (`Switch to <title>?` with `Cancel` / `Discard and switch`; cancelling reverts the picker). Cancelling keeps the current dataset and its imports; confirming discards the imported tables and loads the target seed only.
