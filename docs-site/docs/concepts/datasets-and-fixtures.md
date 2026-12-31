---
title: Datasets and fixtures
description: The fixture JSON format, dataset reference rules, bundled samples, and the dataset switch lifecycle.
---

A dataset is a named seed script. SQL Workbench loads it into an empty in-memory database and
uses the same seed on every reset. Fixture files are plain JSON containing readable SQL.

## Fixture v1

```json title="fixtures/reading-list.json"
{
  "id": "reading-list",
  "kind": "sqlite-dataset",
  "version": 1,
  "title": "Reading list",
  "description": "A small list of books to read.",
  "reset": {
    "sql": "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, pages INTEGER);\nINSERT INTO books (title, pages) VALUES ('Database Internals', 376);"
  }
}
```

Validation rules enforced when a fixture loads:

| Rule | Failure behavior |
| --- | --- |
| File must be a JSON object. | Plain-language setup error. |
| `id` must match `^[a-z0-9]+(-[a-z0-9]+)*$`. | Setup error names the invalid id. |
| `id` must equal the requested dataset id. | Setup error explains the mismatch. |
| `kind` must be `"sqlite-dataset"`. | Setup error names the received kind. |
| `version` must be `1`. | Setup error explains version support. |
| `title` must be a non-empty string. | Setup error asks for a title. |
| `encoding` must be absent. | Setup error explains that base64 seeds are rejected. |
| `reset` must be an object with a non-empty string `sql`. | Setup error explains where seed SQL belongs. |

Seed SQL is executed statement by statement through SQLite's `exec`, so it must be valid SQL and
should be idempotent because it runs on every load and reset. The bench publishes the new
database only after every seed statement succeeds; a failed seed does not replace the previous
database.

## Dataset references

| Reference | Resolution |
| --- | --- |
| `dataset="ecommerce"` | Fetches `fixtures/ecommerce.json` relative to the page URL. |
| `dataset="/datasets/books.json"` | Fetches `/datasets/books.json` verbatim. |
| `dataset="https://example.com/books.json"` | Fetches that URL verbatim. |

For locations, the dataset id is the last path segment without a trailing `.json`. For slugs, it
is the slug itself. The fixture's `id` must match that derived id.

Bare slugs are resolved relative to the document URL. On a page at `/lessons/one/`, a bare slug
requests `/lessons/one/fixtures/ecommerce.json`. Use a root-relative path or absolute URL when the
page is nested.

## Bundled samples

The repository ships five fixtures in `public/fixtures/`:

| Id | Tables | Rows and practice focus |
| --- | --- | --- |
| `bookshop` | `authors`, `books` | 28 authors, 64 books. First `SELECT`, `WHERE`, `ORDER BY`, `LIKE`, `IS NULL`. |
| `ecommerce` | `customers`, `products`, `orders`, `order_items` | 6 customers across 6 regions, 4 products, 10 orders, 12 line items. Joins and grouping. |
| `bike-rentals` | `stations`, `customers`, `rentals` | 727 rentals across 16 stations. Joins, `GROUP BY`, `HAVING`, self-join, `strftime`. |
| `food-delivery` | `customers`, `restaurants`, `orders`, `order_items` | 586 orders over a year. `strftime`, `CASE WHEN`, subqueries, CTEs, window functions, `COALESCE`. |
| `chinook` | 11 tables | 15,300 rows. Artists, albums, tracks, customers, invoices, and related tables. |

The E-commerce schema:

| Table | Columns |
| --- | --- |
| `customers` | `id`, `name`, `region`, `signup_date` |
| `products` | `id`, `name`, `list_price` |
| `orders` | `id`, `customer_id` (references `customers`), `order_date`, `status`, `total_amount`, `shipped_at` |
| `order_items` | `id`, `order_id` (references `orders`), `product_id` (references `products`), `quantity`, `unit_price` |

Order statuses are `shipped`, `pending`, and `cancelled`.

## Dataset lifecycle

### Boot

On connect, if `dataset` is set, the bench fetches and validates the fixture, seeds the database,
restores saved CSV imports for that dataset id, refreshes the schema, and shows the dataset chip
`<title> · sample data`. A failure appears as a setup error in the results area and blocks the
bench until the page is reloaded.

### Reset

`reset()` (and **Reset data**) checks whether data is dirty. If clean, it is a no-op. If dirty, it
re-seeds the current dataset, restores its saved CSV imports, refreshes the schema, clears the
last result, marks the data fresh, and journals `dataset-reset`. Imported tables for the current
dataset survive reset.

### Switch with `setDataset(ref)`

1. Fetch and validate the target fixture. A bad reference rejects with a fixture error and leaves
   the current dataset in place.
2. If data changed, the editor was modified, or imported tables exist, ask for confirmation.
   Cancelling resolves to the current dataset id and changes nothing.
3. On confirm: discard imported tables, replace the database with the target seed, clear any
   loaded problem, set the editor to a starter query for the new database, and journal
   `dataset-reset` with the new dataset id.

### Clear with `clearDataset()`

Asks for the same confirmation when work would be lost, discards imported tables, replaces the
database with an empty one, clears the problem, clears the editor, journals `dataset-reset` with
fixture `"empty"`, and resolves `true`. Cancelling resolves `false`. The journal itself is kept.

### URL selection

On the standalone page, `?dataset=<slug>` selects a bundled dataset by bare slug only. Invalid
values are ignored with a visible note and never fetched. `?fixture=<slug>` is accepted as a
legacy alias. Host-owned paths and URLs belong in the authored `dataset` attribute, not in a URL
someone can send.

## Notes and limitations

- One fixture seeds one database. To combine fixtures, merge your SQL into a single fixture.
- Seeds are plain SQL, not migration files; each load starts from a fresh in-memory database.
- Large seed scripts lengthen boot and reset. For interactive data, use CSV import instead.
- Custom fixture URLs must be served with JSON content and, for cross-origin URLs, CORS must allow
  the request.

## Related

- [Loading datasets guide](/sql-workbench/guides/loading-datasets/)
- [Importing CSV files](/sql-workbench/guides/importing-csv/)
- [Dataset issues](/sql-workbench/troubleshooting/dataset-issues/)
- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
