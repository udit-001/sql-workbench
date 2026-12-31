---
title: JavaScript methods
description: Methods and properties exposed on the sql-workbench element for running SQL, grading, switching datasets, and reading the journal.
---

Methods are available on the custom element instance. Calling a method before the element is
connected or after it is disconnected throws `"sql-workbench is not connected"`.

## Summary

| Member | Signature | Returns | Description |
| --- | --- | --- | --- |
| `run` | `(sql: string, opts?: { actor?: "learner" \| "agent" })` | `Promise<Outcome \| undefined>` | Fill editor, execute SQL against the working database, and journal a `query` run event. Never grades. |
| `runGraded` | `(sql: string, opts?: { actor?: "learner" \| "agent" })` | `Promise<{ outcome: Outcome; verdict?: StepVerdict }>` | Run against the original seed like Check, grade against the loaded problem, and journal query + step events. |
| `setProblem` | `(problem: Problem \| null)` | `void` | Swap the problem slot. Not journaled. `null` returns to a plain query runner. |
| `loadedProblem` | getter | `Problem \| null` | The currently loaded problem, or `null`. |
| `reset` | `()` | `Promise<void>` | Restore the current dataset seed and its saved CSV imports when the data is dirty. |
| `setDataset` | `(ref: string)` | `Promise<string>` | Fetch, confirm if needed, and switch dataset. Resolves to the loaded id or the current id on cancel. |
| `clearDataset` | `()` | `Promise<boolean>` | Replace the dataset with an empty database after confirmation. Resolves `true` if switched, `false` if cancelled. |
| `exportMarkdown` | `()` | `Promise<string>` | The current journal as a day-grouped Markdown practice log. |
| `events` | `()` | `Promise<WorkbenchEvent[]>` | Journal events, newest first. |
| `tableCount` | getter | `number` | Number of user tables in the current database. |

## `run(sql, opts?)`

Runs SQL as if typed into the editor. It also sets the editor value and clears the caret.

```js
const bench = document.querySelector("sql-workbench");

const outcome = await bench.run("SELECT * FROM orders LIMIT 5");
if (outcome?.kind === "ok") {
  const result = outcome.statements.at(-1);
  console.log(result?.kind === "ok" ? result.rowCount : result?.message);
} else if (outcome?.kind === "error") {
  console.log(outcome.message);
}
```

- A blank or whitespace-only query returns `undefined` and journals nothing.
- SQL errors resolve to `{ kind: "error", message }`; they do not reject.
- Engine failures reject with `"engine restarted: <reason>"` or `"engine failed: <reason>"`.
  A learner Stop rejects with `"Query stopped"`.
- Journals a `query` event with `mode: "run"` and the `actor` option (`"learner"` default).
- Never grades, even when a problem is loaded.

`Outcome` is either a successful or failed run. Both carry every executed statement in order;
the failing statement is included on errors.

```ts
type StatementOutcome =
  | {
      kind: "ok";
      sql: string;
      columns: string[];
      rows: SqlValue[][]; // at most 500 rows
      rowCount: number;   // total before cap
      truncated: boolean;
      ms: number;
    }
  | { kind: "error"; sql: string; message: string; ms: number };

type Outcome =
  | { kind: "ok"; statements: StatementOutcome[]; ms: number; match?: MatchResult }
  | {
      kind: "error";
      statements: StatementOutcome[];
      ms: number;
      message: string;
      match?: MatchResult;
    };
```

## `runGraded(sql, opts?)`

The programmatic form of **Check answer**. It does not replace the editor's SQL (unlike `run`).

```js
const { outcome, verdict } = await bench.runGraded(
  "SELECT region, COUNT(*) FROM orders o JOIN customers c ON c.id = o.customer_id GROUP BY region",
  { actor: "agent" },
);

console.log(outcome.kind, verdict?.outcome);
```

- Runs in a throwaway database rebuilt from the dataset's original seed statements; the working
  database is untouched.
- Journals a `query` event with `mode: "check"`, and, when a problem is loaded, a paired `step`
  event with `outcome: "pass" | "miss"`. `verdict` is `undefined` when no problem is loaded.
- A blank query rejects with `"blank query — nothing to run"`.
- Engine failures reject the same way as `run()`.
- Imported CSV tables are not in the Check database.
- `actor` defaults to `"learner"`; `"agent"` marks author pre-flight or verification runs.

## `setProblem(problem | null)`

Swaps the problem slot without remounting. The `Problem` shape:

```ts
interface Problem {
  title?: string;    // journal-facing title
  concept?: string;  // free grouping tag
  prompt?: string;   // shown above the editor
  starter?: string;  // prefilled editor SQL when the slot is set; omit to clear
  test: Expectation; // rows required; columns, order, error optional
}

interface Expectation {
  rows: SqlValue[][];
  columns?: string[];
  order?: boolean; // default false
  error?: string;  // case-sensitive substring match
}
```

```js
bench.setProblem({
  title: "Top customers",
  concept: "order-by-limit",
  prompt: "List the three customers with the most orders.",
  starter: "SELECT c.name, COUNT(*) AS orders\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nGROUP BY c.id\nORDER BY orders DESC\nLIMIT 3;",
  test: {
    rows: [
      ["Ada", 4],
      ["Grace", 3],
      ["Linus", 2],
    ],
    order: true,
  },
});

console.log(bench.loadedProblem?.title); // "Top customers"
bench.setProblem(null); // plain query runner again
```

- `setProblem()` sets the prompt, shows or hides **Check answer**, replaces the editor value with
  `starter ?? ""`, and clears the previous verdict.
- It is not journaled.
- Passing `null` clears the prompt and problem while keeping the current data.
- Use `loadedProblem` to read the current object; the returned object is the loaded problem or
  `null`.

## `reset()`

Restores the current dataset's seed and saved CSV imports.

```js
await bench.reset();
```

- If the data is already fresh (no potentially mutating SQL ran since the last seed), this is a
  no-op and does not journal an event.
- When dirty, it re-seeds the database, restores saved imports for the current dataset, refreshes
  the schema, clears the last result, marks the data fresh, and journals `dataset-reset`.
- It does not clear the journal or the editor draft.

## `setDataset(ref)`

Fetches and switches to another fixture without a page reload.

```js
try {
  const id = await bench.setDataset("bike-rentals");
  console.log("now on", id);
} catch (error) {
  console.error(error.message);
}
```

- `ref` accepts the same forms as the `dataset` attribute: a bare slug, a root-relative path, or
  an absolute URL. A rejected fetch/validation throws a `FixtureError` and leaves the current
  dataset in place.
- If table/data changes, edited SQL, or imported tables would be lost, the user is asked to
  confirm. Cancelling resolves to the current dataset id and changes nothing.
- On confirm: imported tables are discarded, the target fixture seeds the database, the problem is
  cleared, the editor gets a starter query for the new database, and `dataset-reset` is journaled.
- Resolves to the loaded dataset id.

## `clearDataset()`

Switches to an empty database after the same confirmation check.

```js
const cleared = await bench.clearDataset();
console.log(cleared ? "empty database ready" : "cancelled");
```

- Resolves `true` when switched, `false` when cancelled.
- Discards imported tables, clears the problem, clears the editor, journals `dataset-reset` with
  fixture `"empty"`, and removes the element's `dataset` attribute on success.
- The journal keeps its events.

## `exportMarkdown()`

Returns the journal as Markdown grouped by local day, with fenced SQL blocks, row counts, execution
times, verbatim errors, and pass/miss lines.

```js
const markdown = await bench.exportMarkdown();
```

An empty journal returns a document stating there are no practice runs yet.

## `events()`

Returns the stored journal entries, newest first. Each entry has the same shape as the
`workbench-event` detail.

```js
const events = await bench.events();
```

## `tableCount`

A getter for the current number of user tables, excluding SQLite internal tables.

```js
console.log("tables:", bench.tableCount);
```

## Methods not exposed on the element

The internal `WorkbenchHandle` interface also contains `setTheme`, `followHost`, `problem`, and
`dispose`. These are not methods on the `<sql-workbench>` element. Change theme through the
`theme` attribute, and remove the element from the DOM to dispose it.

## Related

- [Events](/sql-workbench/reference/events/)
- [HTML attributes](/sql-workbench/reference/attributes/)
- [Grading model](/sql-workbench/concepts/grading-model/)
- [Creating graded exercises](/sql-workbench/guides/graded-exercises/)
