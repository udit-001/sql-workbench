# Docs page, URL params, and embedded theme

The docs page hosts several benches with page chrome (theme toggle, copy buttons, mobile section menu) and URL params; the component also embeds in a host page and follows the host's theme relay.

## Sub-features

- `url-dataset` loads a named fixture into the first bench on the page via `?dataset=<slug>`.
- `url-mode` flips the first bench into the card layout via `?mode=card`.
- `url-sql` documents `?sql=…` pre-filling the first bench's editor (known failing journey, see Gotchas).
- `page-theme` toggles the page theme; writes `pharos_theme` and `html[data-theme]`; every bench on the page follows.
- `embed-relay` a hosted bench in an iframe follows one `{ type: "theme", theme }` message and leaves `pharos_theme` untouched.
- `copy-buttons` adds a Copy button to every `pre[data-copy]` block and confirms with `Copied` (or `Ctrl+C` when the clipboard is blocked).
- `mobile-nav` shows a section disclosure at narrow widths; opens on click and closes on a link, Escape, or an outside click.

## How to get to it (user POV)

- Open the docs page `$VERIFY_URL/index.html` (or `/` ) and the standalone page `$VERIFY_URL/standalone.html`.
- Append URL params: `?dataset=<slug>`, `?mode=card`, `?sql=<text>`.
- Choose `Toggle light or dark theme` in the page header.
- Choose a `Copy` button under a code block.
- At a narrow viewport, choose the `Jump to a section` disclosure (`☰`) in the page header.

## Driving it with agent-browser

Preconditions:

- The skill's Launch setup and Doctor check pass; fresh agent-browser session.

- **Dataset and card params.** Open `$VERIFY_URL/index.html?dataset=chinook&mode=card` and wait for the `#hero` bench's run button to be enabled. Evaluate `document.getElementById("hero")`: `dataset` is `chinook`, the dataset chip reads `Chinook (music store) · sample data`, `data-mode` is `card`, the `Check answer` button is hidden, and the editor holds `SELECT *\nFROM Album\nLIMIT 10;`.
- **`?sql=` journey (expected failure).** Open `$VERIFY_URL/index.html?sql=SELECT%201%20AS%20one;` and wait for `#hero`. The element's `sql` attribute is `SELECT 1 AS one;` but the editor still holds `SELECT *\nFROM customers\nLIMIT 10;`. Record this as a failing journey with both observed values; the documented behavior does not occur.
- **Page theme toggle.** Open `$VERIFY_URL/index.html` and wait for `#hero`. Before: `document.documentElement.dataset.theme` equals each bench's `data-theme` and `localStorage.getItem("pharos_theme")` is null (headless defaults light; record the initial value you see). Choose the header toggle `agent-browser click "#theme-toggle"` (the light-DOM header button, not a bench toggle). After: `localStorage.getItem("pharos_theme")` is the new theme, `document.documentElement.dataset.theme` matches it, and `#hero`, `#card-demo`, and `#problem-demo` all carry the same `data-theme`. Take a screenshot showing the page and a bench in the new theme.
- **Embed theme relay.** Copy the helper and open it on the dev server:

  ```sh
  cp .agents/skills/verify-sql-workbench/scripts/embed-host.html ./verify-embed-host.html
  agent-browser open "$VERIFY_URL/verify-embed-host.html"
  ```

  Wait for the iframe bench: `agent-browser wait --fn '(() => { const f = document.getElementById("bench-frame"); const w = f.contentDocument?.querySelector("sql-workbench"); return !!w && !w.shadowRoot.querySelector("#run-btn").disabled; })()'`. Before: the iframe bench `data-theme` is `light` and `f.contentWindow.localStorage.getItem("pharos_theme")` is null. Choose `Switch theme to dark` (`agent-browser find role button click --name "Switch theme to dark"`). After: the iframe bench's `data-theme` is `dark` while `pharos_theme` is still null. Choose `Switch theme to light` and confirm `data-theme` returns to `light`. Delete `./verify-embed-host.html` in cleanup.
- **Copy button.** On the docs page choose the first `Copy code to clipboard` button (`agent-browser find role button click --name "Copy code to clipboard"`). Wait for the first `pre[data-copy] .copy-btn` text to stop being `Copy`; it is `Copied` (or `Ctrl+C` when the clipboard write is denied). The label returns to `Copy` after about 1.4 s.
- **Mobile section menu.** Run `agent-browser set viewport 480 800` on the docs page. Choose the disclosure (`agent-browser click "#nav-menu summary"`); `document.getElementById("nav-menu").open` is true. Press `agent-browser press Escape`; `open` is false. Open it again and choose a link in the menu (for example `find role link click --name "Graded problems"`): `location.hash` becomes `#problems` and the menu closes.
- **Proof.** Under `$ART/docs-embed/`, save screenshots and ARIA snapshots for the themed page, the embed host before/after the relay (with the eval values), and the open mobile menu.

## Gotchas

- `?sql=` is documented in `index.html` and set by `src/docs.ts`, but it does not reach the editor on the docs hero. The element is already defined and mounted by the time the docs module sets the attribute, and the component reads `sql` only at connect. `?mode=card` works because `mode` is a live observed attribute, and `?dataset=` works because it is applied before the custom element is defined. Report `?sql=` as a failure; do not substitute the `sql` attribute as proof of the URL param.
- The docs page holds five benches with duplicate button and textbox labels. Scope snapshots (`-s "#hero"`, `-s "#problem-demo"`) and `eval` to the element id. The header theme button is light-DOM `#theme-toggle`; bench toggles reuse that id inside their shadow roots.
- The sticky page header covers bench buttons; call `scrollintoview` on the bench before clicking inside it.
- Headless Chrome can deny `navigator.clipboard.writeText`; the copy button then labels the fallback `Ctrl+C`. Assert the label changed, not an OS clipboard value.
- `theme-embed` requires the host page on the same origin as the app so `eval` can read the iframe document; the helper is copied to the repo root for that reason and deleted after the run. A fresh agent-browser session starts with no `pharos_theme` value.
- `embed-host.html` loads `/standalone.html?dataset=bookshop` in the iframe, which is itself a full standalone page (it has its own dataset picker and top-level chrome). The bench still sees `window.parent !== window`, so it follows the relay and leaves the shared key alone.
