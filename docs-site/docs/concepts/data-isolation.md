---
title: Data isolation
description: How shadow DOM, namespaces, per-instance databases, and storage keys keep benches and host pages separate.
---

Two benches on one page should not interfere with each other, and an embedded bench should not
leak styles into the host page. SQL Workbench uses shadow DOM, per-instance engines, and a
namespace key to separate those concerns.

## Shadow DOM

Each `<sql-workbench>` attaches an open shadow root and renders its markup and styles inside it.

- Host page CSS does not style internals by default. Inherited properties and CSS custom
  properties pass through.
- The component's stylesheet does not affect the host page.
- Hosts interact through documented attributes, methods, events, and CSS parts, not by querying
  internal element ids.
- A host can still read the shadow root through the public `shadowRoot` property because the root
  is open, but that is not part of the stable interface.

## Per-instance database

Every mounted element spawns its own WebAssembly worker with its own in-memory SQLite database.
Running a query in one bench does not read or change another bench's tables. Exporting a
journal, resetting data, importing a CSV, or switching datasets affects only that instance's live
database.

## Namespaces and persisted state

Persistent browser state is keyed by the `namespace` attribute. The IndexedDB database name is
`sqlwb:<namespace>`; if the attribute is omitted, the namespace is `sql-workbench` and instances
share that storage.

Within a namespace, the bench stores:

- the journal (`sqlwb:journal-events`),
- the unfinished editor draft (`sqlwb:editor-draft`),
- imported CSV table records (`sqlwb:csv-tables`), tagged with the current dataset id.

Use a distinct namespace per exercise or lesson that should keep its own history, draft, and
imports. Two instances with the same namespace have separate live databases, but they read and
write the same persisted journal and draft records, so the last writer wins for those records.
Give every independent embed its own namespace.

## Dataset-scoped imports

Imported CSV tables are recorded with the loaded dataset id. Loading or resetting the same
dataset restores its saved imports. Switching to a different dataset or clearing to no sample data
discards the stored imports after confirmation, and they are never replayed into the new dataset.

A Check runs against a throwaway database built from the seed script, separate from the learner's
working database and separate from imported CSV tables.

## Host page and network

SQL Workbench has no backend and sends no telemetry. Data entered in the editor, imported CSV
contents, journal events, and drafts stay in the browser tab and its local IndexedDB.

The only network request the component makes is the `dataset` fixture fetch when a dataset is
configured or switched. If you use a cross-origin fixture URL, that host sees a normal HTTP
request.

## Notes and limitations

- Storage is per origin. Two different host origins do not share a namespace's data.
- Clearing browser site data removes journals, drafts, and imports.
- If IndexedDB is unavailable, persistence falls back to in-memory storage for the session.
- The standalone playground and an embedded bench on the same origin share the `pharos_theme`
  localStorage key for theme mode, but separate namespaces keep their journals and drafts apart.

## Related

- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
- [CSS custom properties](/sql-workbench/reference/css-custom-properties/)
- [CSS parts](/sql-workbench/reference/css-parts/)
- [Importing CSV files](/sql-workbench/guides/importing-csv/)
