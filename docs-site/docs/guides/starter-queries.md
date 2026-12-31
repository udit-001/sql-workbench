---
title: Configuring starter queries
description: Prefill the SQL editor with a starter query, rely on the automatic default, and understand how drafts survive reloads.
---

A starter query gives the learner a starting point without hiding the SQL they need to write. The
page can prefill it, or the bench can derive one from the loaded dataset.

## What you will accomplish

Set a boot-time starter query with `sql`, understand when the bench supplies its own starter,
and control whether an unfinished edit returns after a reload.

## Prerequisites

- A working embed. See [Your first workbench](/sql-workbench/getting-started/first-workbench/).

## Prefill with the `sql` attribute

Use the `sql` attribute on the element. It is read once when the element connects.

```html
<sql-workbench
  namespace="lesson-like"
  dataset="/fixtures/bookshop.json"
  sql="SELECT title FROM books WHERE title LIKE '%';"
  autofocus
  style="display:block;height:560px"
></sql-workbench>
```

The query is placed in the editor as the baseline. Prefilling is not an attempt: nothing is
journaled, and a syntax error in the starter appears only when the learner runs it.

Set the attribute on the server or in static HTML. Changing `sql` after the element has connected
does not replace the editor content; use the JavaScript API or `setProblem()`.

## The automatic default

When a dataset is loaded and no `sql` attribute is given, the bench prefills a query over the
first table:

```sql
SELECT *
FROM <first_table>
LIMIT 10;
```

The table order comes from SQLite's schema listing, sorted by name. If the database has no tables,
the starter is empty.

A problem declared in HTML on an element with a dataset still boots with the dataset-derived
starter when `sql` is absent. To run a recall problem from a blank editor, swap the slot with
`setProblem()` and omit `starter`:

```js
bench.setProblem({
  title: "Titles starting with The",
  prompt: "Find every book whose title starts with The.",
  test: { rows: [["The Pragmatic Programmer"]] },
});
```

`setProblem()` sets the editor to `starter ?? ""`, so omitting `starter` clears it. Declarative
problems can also start from the dataset-derived query and let learners replace it.

## Draft persistence

Edits are saved to IndexedDB under the element's namespace while the learner types. On the next
load, a saved draft is restored only when:

- it belongs to the same baseline text (the starter query it was edited from), and
- it differs from that baseline.

If the starter, problem, or dataset changes, the baseline changes and the old draft is discarded.
Programmatic editor updates, such as `run()`, `setProblem()`, or a dataset switch, also reset the
baseline and clear the old draft.

## Focus the editor

Add `autofocus` to focus the editor after boot. It is off by default because a bench embedded
mid-page should not steal keyboard focus. Use it when the workbench is the main task, such as a
card drill in its own page or iframe.

```html
<sql-workbench autofocus namespace="focused-drill" dataset="ecommerce"></sql-workbench>
```

## Expected result

- The editor opens with the configured starter or the dataset-derived query.
- Calling `setProblem()` without `starter` clears the editor to a blank baseline.
- An unfinished edit returns after a reload when the baseline still matches.
- Changing problem or dataset starts from the new starter, not the previous draft.
- `autofocus` places the caret in the editor when the page loads.

## Notes and limitations

- Drafts are local to the browser and namespace. There is no cross-device sync.
- A learner's draft is visual editor state, not a journal event; it does not appear in History.
- Programmatic execution through `run()` changes the editor value and therefore clears a draft
  that was based on the previous text.

## Related

- [HTML attributes](/sql-workbench/reference/attributes/)
- [Card mode](/sql-workbench/guides/card-mode/)
- [Storage and persistence](/sql-workbench/concepts/storage-and-persistence/)
- [Creating graded exercises](/sql-workbench/guides/graded-exercises/)
