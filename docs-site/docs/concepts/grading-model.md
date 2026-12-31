---
title: Grading model
description: How expected rows are normalized and compared, what passes, and what learners see on a miss.
---

SQL Workbench grades the result of the learner's query, never the query text. Any query that
produces the expected result passes. Grading is all-or-nothing: a verdict is `pass` or `miss`, with
no partial score.

## The Expectation shape

```ts
interface Expectation {
  rows: SqlValue[][]; // expected result rows, aligned to selected columns
  columns?: string[];  // optional exact column names, in order
  order?: boolean;     // require exact row order; default false
  error?: string;      // when set, the query must fail with an error containing this
}
```

The declarative `test` attribute accepts a JSON array of rows, which becomes `{ rows }`. Use
`setProblem({ test: { ... } })` when you need `columns`, `order`, or `error`.

An invalid `test` attribute surfaces a boot error naming the attribute, such as a missing `test`,
invalid JSON, a non-array value, or rows that are not arrays.

## Comparison rules

### Rows and cells

- The expected and actual row arrays must have the same length.
- Each row must have the same number of cells at each position.
- `NULL` matches only `NULL`. It is distinct from empty text `""`.
- Numbers match numerically at the precision written in the expected row:
  - An expected integer matches an exact integer value.
  - An expected decimal with `d` decimal places accepts a difference up to `0.5 * 10^-d`.
  - Numeric strings such as `"460.0"` are normalized as numbers.
  - Exponential values without fixed decimal precision fall back to a relative tolerance of `1e-9`.
- Strings compare exactly and case-sensitively.
- Other values are compared by their normalized representation.

### Row order

By default, row order is ignored: both expected and actual rows are sorted before comparison
using `null` < numbers < text (text uses locale comparison). Set `order: true` only for exercises
whose point is `ORDER BY`.

### Columns

When `columns` is provided, the actual result column names must match the expected names exactly
and in order before rows are compared. Omit `columns` to ignore column names.

### Errors

If `error` is set:

- A query error whose verbatim message contains the expected substring (case-sensitive) passes.
- A successful query fails with "the problem expects a query failure — this run succeeded".
- A different error fails with a mismatch detail.

If `error` is not set, an SQL error fails grading with "the query failed before producing rows".

### Row cap

Grading uses the full query result, captured before the 500-row display cap. The UI still shows
the first 500 rows and reports the true row count.

## Verdict feedback

A passing verdict shows `✓ Passed`. A miss shows the category detail from the comparator:

| Kind | Example detail |
| --- | --- |
| Columns | `result columns are [a, b], expected [a, c]` |
| Count | `query returned 2 rows, expected 3` |
| Rows | `row 2 differs — expected (...), got (...)` |
| Error | `failed with a different error than this problem tests for` |

If the learner changed their working copy before a Check, the verdict adds a note that the check
ran against the original data and suggests Reset data to see the same result.

After a Check, a later Run keeps the verdict visible but marks it stale with "From your last
check". Swapping the problem with `setProblem()` clears it.

## Run vs Check

| Action | Database | Grades? | Journal events |
| --- | --- | --- | --- |
| Run | Learner's working database | No | `query` (`mode: "run"`) |
| Check / `runGraded()` | Throwaway copy of original seed | Yes, if a problem is loaded | `query` (`mode: "check"`) plus `step` if graded |

Check never sees imported CSV tables because the throwaway database is built from the dataset's
seed statements only. Present a problem with a prompt and `test` attribute or call
`setProblem()`; there is no list or progression UI in the component.

## Notes and limitations

- Passing is based only on the result, not on efficiency, style, or intermediate steps.
- Students can produce the expected rows with any valid SQLite query.
- `step` journal events carry `title`, `concept`, `outcome`, and optional `actor`, paired with the
  query event by `queryId`. They do not store the comparator detail.
- A test that expects a specific error is useful for error-reading lessons; use a substring that
  appears in SQLite's verbatim message.

## Related

- [Creating graded exercises](/sql-workbench/guides/graded-exercises/)
- [SQL execution](/sql-workbench/concepts/sql-execution/)
- [Events](/sql-workbench/reference/events/)
- [JavaScript methods](/sql-workbench/reference/methods/)
