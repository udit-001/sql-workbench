---
title: Dataset issues
description: Diagnose fixture loading failures, invalid fixture JSON, path resolution problems, and dataset switching issues.
---

Dataset problems show up as setup errors in the results area or as a rejected `setDataset()`
promise. The message names the url and the reason.

## The fixture returns 404 or is unreachable

- **Bare slug resolution:** `dataset="ecommerce"` fetches `fixtures/ecommerce.json` relative to
  the current page URL. A nested page at `/lessons/one/` looks for
  `/lessons/one/fixtures/ecommerce.json`. Use a root-relative path
  (`dataset="/fixtures/ecommerce.json"`) or an absolute URL.
- **Page served from `file://`:** module scripts and fixture fetches are often blocked. Serve the
  page from `http://localhost` or your web server.
- **Hosting path:** confirm the JSON file is actually deployed at the URL. On GitHub Pages project
  sites, remember the repository base path if you use root-relative URLs.
- **Custom host:** a cross-origin fixture URL needs CORS headers that allow your page's origin, and
  a JSON content response.

## Fixture validation failures

The fixture's `id` must equal the dataset id derived from the reference:

- For `fixtures/reading-list.json` or `dataset="reading-list"`, the id is `reading-list`.
- For `https://example.com/data/books.json`, the id is `books`.
- For `dataset="/datasets/books"` with no `.json` suffix, the id is `books`.

Other validation rules:

| Problem | Fix |
| --- | --- |
| `id` is not lowercase letters/digits/hyphens | Use a slug like `reading-list` (no underscores, spaces, or uppercase). |
| `kind` is not `"sqlite-dataset"` | Set `kind` to `"sqlite-dataset"`. |
| `version` is not `1` | Set `version` to `1`; this bench supports v1 only. |
| Missing or empty `title` | Add a non-empty human-readable `title`. |
| `encoding` present | Remove it and put readable SQL in `reset.sql`. Base64 seeds are rejected by design. |
| Missing `reset` or empty `reset.sql` | Add `"reset": { "sql": "CREATE TABLE …" }`. |
| Top-level array or non-object | Wrap the fixture in a JSON object. |

## Seed SQL fails during load

If SQLite rejects the seed script, boot fails with a setup error instead of showing a partially
seeded database. Check the reset SQL by running it in a plain SQLite client: statements must be
valid SQLite, tables referenced in foreign keys should be created before child rows, and the
script should be safe to run repeatedly because it runs on every load and reset.

## Switching datasets is cancelled or rejected

- **Rejected:** `setDataset()` fetches and validates the target before confirming. A bad reference
  rejects with the fixture error and leaves the current dataset in place.
- **Cancelled:** if the learner cancels the confirmation, `setDataset()` resolves to the current
  dataset id and nothing changes.
- **Confirmation appears:** when data changed, editor SQL was modified, or imported tables exist.
  The dialog lists what will be discarded.
- **Imported tables disappear:** switching datasets or clearing to no sample data discards
  imported CSV tables after confirmation. They are never replayed into the new dataset.

## Standalone `?dataset=` is ignored

The standalone page accepts only a bare slug (lowercase letters, digits, hyphens) in the query
string. A path, URL, uppercase, or underscore is rejected with a visible note, and the bench boots
empty. Use a slug such as `?dataset=bookshop`. The legacy `?fixture=` alias is accepted, but
`?dataset=` is preferred. Host-owned locations belong in the `dataset` attribute, not the URL.

## Related

- [Datasets and fixtures](/sql-workbench/concepts/datasets-and-fixtures/)
- [Loading datasets](/sql-workbench/guides/loading-datasets/)
- [Common errors](/sql-workbench/troubleshooting/common-errors/)
- [Data isolation](/sql-workbench/concepts/data-isolation/)
