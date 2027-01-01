# Remember an unfinished editor draft

The bench remembers an unfinished editor query across reloads of the same dataset, clears it when the editor returns to the starter query or the dataset changes, and scopes it to the bench namespace.

## Sub-features

- `draft-restore` reloading the page (or reopening the same dataset URL) restores the typed editor text and sets the statusbar to `Restored your unfinished query`.
- `draft-clear` editing the text back to the boot prefill clears the stored draft; the next load shows the prefill and `Ready`.
- `draft-scope` one draft lives per namespace in IndexedDB, keyed to the boot prefill baseline; loading a different dataset discards a mismatched draft and shows that page's prefill, and a programmatic editor change (dataset switch/reset) clears the draft.

## How to get to it (user POV)

- Type a query in the `SQL query` editor, then reload the page or reopen the same `?dataset=<slug>` URL.
- Edit the editor back to the starter query, or switch datasets, to clear it.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session (empty IndexedDB).

- **Restore after reload.** Open `$VERIFY_URL/standalone.html?dataset=ecommerce`, wait for boot, and observe the editor holds `SELECT *\nFROM customers\nLIMIT 10;` with statusbar `Ready`. Fill `SELECT name FROM customers ORDER BY name;` into the `SQL query` textbox, run `agent-browser reload`, and wait for boot. The editor holds the typed query and the statusbar reads `Restored your unfinished query`. Take a screenshot and ARIA snapshot.
- **Clear at baseline.** Fill the editor with the exact prefill `SELECT *\nFROM customers\nLIMIT 10;`, reload, and wait for boot. The editor holds the prefill and the statusbar reads `Ready` (the draft is gone).
- **Discard on dataset change.** Fill `SELECT name FROM customers;`, reload and observe the restore, then open `$VERIFY_URL/standalone.html?dataset=bookshop`. The editor shows the bookshop prefill `SELECT *\nFROM authors\nLIMIT 10;` with statusbar `Ready`. Reopen `$VERIFY_URL/standalone.html?dataset=ecommerce`: the editor shows the ecommerce prefill `SELECT *\nFROM customers\nLIMIT 10;` and `Ready`; the old draft does not return.
- **Proof.** Under `$ART/editor-draft/`, keep screenshots and ARIA snapshots after restore, after clear-at-baseline, and after the dataset switch.

## Gotchas

- The restore status shares the statusbar with boot notices: `Restored your unfinished query` replaces `Ready` and stays until the next action. Recipes that assert `Ready` immediately after boot need a fresh browser session (or a cleared draft).
