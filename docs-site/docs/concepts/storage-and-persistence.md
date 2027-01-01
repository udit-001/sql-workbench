---
title: Storage and persistence
description: What SQL Workbench saves in IndexedDB and localStorage, what survives reloads, and what is discarded.
---

SQL Workbench persists three things per namespace: the journal, the unfinished editor draft, and
imported CSV tables. The live SQLite database itself is in memory and is rebuilt from the dataset
seed on each load.

## IndexedDB layout

The bench opens one IndexedDB database per namespace:

- Database name: `sqlwb:<namespace>`, default namespace `sql-workbench`.
- Version: `1`.
- Object store: `kv`, with keys prefixed `sqlwb:`.

| Key | Value | Written when |
| --- | --- | --- |
| `sqlwb:journal-events` | Array of journal events, oldest first | Every journaled action |
| `sqlwb:editor-draft` | `{ sql, baseline }` | Learner edits differ from the baseline |
| `sqlwb:csv-tables` | `{ datasetId, tables: ImportedTable[] }` | A CSV import is saved or removed |

The journal keeps the newest 2,000 events and drops duplicate ids. Consecutive identical attempts
are not appended again (mutation runs are always recorded). The draft is deleted when it matches
the baseline. The CSV record is deleted when no imported tables remain or when the dataset is
switched or cleared.

## IndexedDB fallback

If IndexedDB is unavailable or fails to open, the bench logs a warning and falls back to an
in-memory store for the session. The bench remains usable, but journals, drafts, and imports do
not survive a reload.

## LocalStorage

The shared `pharos_theme` key holds a host's theme mode (`system`, `light`, or `dark`) and is used
by the theme resolution rules. Embedded benches read it and never write it. The playground page
owns the key through the bench's own theme toggle and mirrors it into the site theme. Any other
local storage use belongs to the host page or the docs site, not the component.

## Lifecycle matrix

| Action | Journal | Draft | Imported CSV tables | Live database |
| --- | --- | --- | --- | --- |
| Reload same dataset | Restored | Restored if baseline matches | Restored | Rebuilt from seed |
| Run query | Appended | Updated | Unchanged | Changed by SQL |
| Tidy SQL | No event | Updated | Unchanged | Unchanged |
| New query | No event | Cleared | Unchanged | Unchanged |
| Reset data (dirty) | `dataset-reset` appended | Unchanged | Restored after re-seed | Rebuilt from seed |
| Reset data (clean) | No event | Unchanged | Unchanged | Untouched |
| Switch dataset | Kept; `dataset-reset` appended | Reset to new starter, old draft cleared | Discarded after confirm | Rebuilt from new seed |
| Clear to empty | Kept; `dataset-reset` appended | Cleared | Discarded after confirm | Empty |
| Change namespace by remounting | New namespace's journal | New namespace's draft | New namespace's imports | New engine |

## What is not persisted

- The live SQLite memory database. Rebuilding from the fixture seed is the source of truth.
- Any loaded problem. Problems are supplied by element attributes or `setProblem()` on each mount.
- Result tables and verdicts. They belong to the current view state.
- Storage for a different namespace.

## Notes and limitations

- Storage is origin-scoped; there is no server sync or cross-device transfer.
- Large journals and CSV files are bounded by the browser's origin storage quota. The journal is
  capped at 2,000 events; CSV files are capped at 50 MB each.
- Removing an imported table drops the SQL table, removes it from the stored CSV record, and
  journals `csv-import-removed`.
- A dataset switch is confirmed when data, editor SQL, or imported tables would be lost. If
  confirmed, imported tables are discarded and not replayed.

## Related

- [Data isolation](/sql-workbench/concepts/data-isolation/)
- [Importing CSV files](/sql-workbench/guides/importing-csv/)
- [Configuring starter queries](/sql-workbench/guides/starter-queries/)
- [Events](/sql-workbench/reference/events/)
