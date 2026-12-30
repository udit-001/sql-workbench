# Grade a learner attempt

A bench can pose a problem with a declared test. Run stays exploratory; Check answer grades the learner's result rows against the original data and records the attempt.

## Sub-features

- `problem-prompt` shows the declared prompt and reveals `Check answer`.
- `run-exploratory` runs the editor SQL, adds a query event, and never grades; a prior verdict stays visible marked `From your last check`.
- `check-pass` grades a correct result as `✓ Passed`.
- `check-miss` grades a wrong result as `✗ Miss` with a one-line difference.
- `attempt-journal` records each Check as a query plus a step event and lists it in a full-mode History tab.
- `card-mode` hides bench chrome (schema, tabs, header) when the element has `mode="card"`.

## How to get to it (user POV)

- The docs page `#problem-demo` bench (`Graded problems: verify what learners write`) declares a prompt, dataset, and test in card mode.
- A full-mode problem bench (no `mode="card"`) shows the same prompt and Check answer plus the schema and tabs; the verification host page provides one to read the attempt journal.
- Choose `Check answer` (or Ctrl/Cmd+Shift+Enter) to grade, `Run query` (or Ctrl/Cmd+Enter) to explore, and `History` to see recorded attempts.
- Hosts declare the same surface with `test='[[...]]'`, child prompt text, and optional `sql`, `concept`, `label`, and `mode` attributes.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.

- **See the prompt and controls.** Open `$VERIFY_URL/index.html#problem-demo`, wait for the bench's run button to be enabled, then run `agent-browser scrollintoview '#problem-demo'`. Evaluate `document.getElementById("problem-demo").shadowRoot.querySelector("#problem-prompt").textContent` and observe `Count the orders per customer region.`. The bench is in card mode (`data-mode="card"`) and its `Check answer` button is visible. Take a scoped snapshot (`agent-browser snapshot -i -s "#problem-demo"`) and keep the `SQL query` textbox ref for the next steps.
- **Miss a graded attempt.** Fill the `#problem-demo` editor (the ref from the scoped snapshot) with `SELECT region, COUNT(*) FROM customers GROUP BY region;`, then choose `Check answer` (`agent-browser find role button click --name "Check answer"`). Wait for `#verdict` to be visible. The verdict reads `✗ Miss` and `row 1 differs — expected (africa, 2), got (africa, 1)`; the results table shows five regions with counts 1, 2, 1, 1, 1; the statusbar reads `5 rows · <ms> ms · showing all`.
- **Pass a graded attempt.** Fill the same editor with `SELECT c.region, COUNT(*) FROM orders o JOIN customers c ON c.id = o.customer_id GROUP BY c.region;`, then choose `Check answer`. Wait for the verdict. The verdict reads `✓ Passed`; the results table shows `africa 2`, `europe 4`, `middle_east 1`, `north_america 2`, `south_asia 1`.
- **Run stays exploratory.** Fill the editor with `SELECT 1;` and choose `Run query` (use the `Run query` ref from the scoped snapshot; the docs page has several). The results table shows one column `1` and one row `1`. After a Check, the verdict stays visible as `✓ Passed` (or the prior verdict) with `From your last check`; before any Check, the verdict box stays hidden. History gains one query event and no step event.
- **Read the attempt journal.** The card-mode `#problem-demo` bench hides its tabs, so use a full-mode bench:

  ```sh
  cp .agents/skills/verify-sql-workbench/scripts/problem-host.html ./verify-problem-host.html
  agent-browser open "$VERIFY_URL/verify-problem-host.html"
  ```

  Wait for boot, snapshot `-s "#problem"`, and repeat the miss and pass checks above. Choose the `History` tab. The list contains `✗` `Missed Orders per region · group-by — see the run above` and `✓` `Solved Orders per region · group-by` alongside the checked queries; the tab count is `(4)` for two Checks. Delete `./verify-problem-host.html` in cleanup.
- **Proof.** Under `$ART/graded-problem/`, capture screenshots (`$PWD/$ART/graded-problem/<step>.png`) and ARIA snapshots (`$ART/graded-problem/<step>.aria.txt`) of the `✗ Miss` verdict, the `✓ Passed` verdict, the stale verdict after a Run, and the History list.

## Gotchas

- Card mode hides the schema sidebar, tabs, and header chrome in the accessibility tree; do not look for `History` or `Results` tabs on `#problem-demo`. The host helper is a full-mode bench for journal proof.
- The docs page has five benches with identical `SQL query`, `Run query`, and `Reset data` labels. Unscoped `find role textbox --name "SQL query"` hits the first bench (`#hero`). Scope snapshots to `#problem-demo` or `#problem`.
- The sticky page header covers bench buttons until you run `agent-browser scrollintoview '#problem-demo'`; a covered click fails with a message naming the covering element.
- Run never grades: it writes a query event only, and an existing verdict survives with the `From your last check` label. Only Check writes a step event.
- Each Check writes two journal events (a query with mode `check` and a step), so History counts grow by two.
- The demo's test declares rows only (no `columns`, no `order`), so row order and numeric formatting do not affect the verdict; assert on the verdict text and the visible rows.
