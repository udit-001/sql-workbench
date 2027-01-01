# Grade a learner attempt

A bench can pose a problem with a declared test. Run stays exploratory; Check answer grades the learner's result rows against the original data and records the attempt.

## Sub-features

- `problem-prompt` shows the declared prompt and reveals `Check answer`.
- `run-exploratory` runs the editor SQL, adds a query event, and never grades; a prior verdict stays visible marked `From your last check`.
- `check-pass` grades a correct result as `✓ Passed`.
- `check-miss` grades a wrong result as `✗ Miss` with a one-line difference.
- `attempt-journal` records each distinct Check as a query plus a step event and lists it in a full-mode History tab; repeating the identical previous Check is deduplicated and records nothing.
- `card-mode` sets `data-mode="card"` on the inner `.bench` when the element has `mode="card"`, hiding the header, schema, tabs (including the Results-bar Export control), statusbar, and tidy controls.

## How to get to it (user POV)

- The docs page `$DOCS_URL/guides/graded-exercises/` embeds a card-mode bench declaring a prompt, dataset, and test (the `guides/card-mode/` page embeds a similar card-mode demo).
- A full-mode problem bench (no `mode="card"`) shows the same prompt and Check answer plus the schema and tabs; the verification host page provides one to read the attempt journal.
- Choose `Check answer` (or Ctrl/Cmd+Shift+Enter) to grade, `Run query` (or Ctrl/Cmd+Enter) to explore, and `History` to see recorded attempts.
- Hosts declare the same surface with `test='[[...]]'`, child prompt text, and optional `sql`, `concept`, `label`, and `mode` attributes.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.

- **See the prompt and controls.** Open `$DOCS_URL/guides/graded-exercises/`, wait for `.wb-demo sql-workbench` `#run-btn` to be enabled, then run `agent-browser scrollintoview ".wb-demo"`. Evaluate `document.querySelector(".wb-demo sql-workbench").shadowRoot.querySelector("#problem-prompt").textContent` and observe `Count the orders per customer region.`. Assert the bench's `namespace` is `docs-sql-workbench-guides-graded-exercises-graded-exercise`, its inner `.bench` has `data-mode="card"`, and `#check-btn` is visible. Take a scoped snapshot (`agent-browser snapshot -i -s ".wb-demo"`) and keep the `SQL query` textbox ref for the next steps.
- **Miss a graded attempt.** Fill the `SQL query` textbox (the ref from the scoped snapshot) with `SELECT region, COUNT(*) FROM customers GROUP BY region;`, then choose `Check answer` using its ref from the scoped snapshot (`agent-browser find role button click --name "Check answer"` also works once the bench is scrolled into view). Wait for `#verdict` to be visible. The verdict reads `✗ Miss` and `row 1 differs — expected (africa, 2), got (africa, 1)`; the results table shows five regions with counts 1, 2, 1, 1, 1; the statusbar textContent reads `5 rows · <ms> ms · showing all` (assert it with `eval`; card mode hides it).
- **Pass a graded attempt.** Fill the same textbox with `SELECT c.region, COUNT(*) FROM orders o JOIN customers c ON c.id = o.customer_id GROUP BY c.region;`, then choose `Check answer`. Wait for the verdict. The verdict reads `✓ Passed`; the results table shows `africa 2`, `europe 4`, `middle_east 1`, `north_america 2`, `south_asia 1`.
- **Run stays exploratory.** Fill the textbox with `SELECT 1;` and choose the scoped `Run query` ref. The results table shows one column `1` and one row `1`. After a Check, the verdict stays visible as `✓ Passed` (or the prior verdict) with `From your last check`; before any Check, the verdict box stays hidden. Calling `.events()` on the bench gains one `query` event with `mode:"run"` and no `step` event.
- **Read the attempt journal.** The card-mode docs bench hides its tabs, so use a full-mode bench:

  ```sh
  cp .agents/skills/verify-sql-workbench/scripts/problem-host.html ./verify-problem-host.html
  agent-browser open "$VERIFY_URL/verify-problem-host.html"
  ```

  Wait for boot, snapshot `-s "#problem"`, and repeat the miss and pass checks above. The element's `events()` returns four events for the two Checks (two `query` events with `mode:"check"` and two `step` events). Choose the `History` tab. The list contains `✗` `Missed Orders per region · group-by — see the run above` and `✓` `Solved Orders per region · group-by` alongside the checked queries; the tab count is `(4)` for two Checks. Delete `./verify-problem-host.html` in cleanup.
- **Proof.** Under `$ART/graded-problem/`, capture screenshots (`$PWD/$ART/graded-problem/<step>.png`) and ARIA snapshots (`$ART/graded-problem/<step>.aria.txt`) of the `✗ Miss` verdict, the `✓ Passed` verdict, the stale verdict after a Run, and the History list.

## Gotchas

- Card mode leaves no reachable History/Results tabs or Export; use the full-mode host helper for journal proof. `data-mode="card"` is on the inner `.bench` (the host's own `dataset.mode` is undefined).
- The embedded docs bench has no id; select it with `.wb-demo sql-workbench` and scope bench snapshots with `-s ".wb-demo"` (`-s "sql-workbench"` fails with `No accessibility node found`).
- The embedded docs bench boots prefilled with `SELECT *\nFROM customers\nLIMIT 10;` even though it declares no `sql` attribute; fill the editor before each graded step.
- The docs header is sticky and covers bench buttons until you run `agent-browser scrollintoview ".wb-demo"`; an unscrolled click can miss the button.
- Run never grades: it writes a query event only, and an existing verdict survives with the `From your last check` label. Only Check writes a step event.
- Each distinct Check writes two journal events (a query with mode `check` and a step), so History counts grow by two.
- The demo's test declares rows only (no `columns`, no `order`), so row order and numeric formatting do not affect the verdict; assert on the verdict text and the visible rows.
