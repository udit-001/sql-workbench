---
name: verify-sql-workbench
description: Verify a sql-workbench change or bug fix end to end in a real browser with agent-browser when unit tests cannot see it.
---

# Verify sql-workbench

Drive the real app through `agent-browser` user paths only (no internal setters or test-only hooks). Read `features/README.md` before driving. Prerequisite: `agent-browser` with Chromium (`npm i -g agent-browser && agent-browser install`).

## Launch

Isolate each run with its own ports, browser session, and artifact directory. The app keeps all state client-side, so runs do not collide.

```sh
export RUN_ID="$(date +%Y%m%d-%H%M%S)-$$"
export ART=".pi/verify/runs/$RUN_ID"
export PORT=4310
export DOCS_PORT=4331
export VERIFY_URL="http://127.0.0.1:$PORT"
export DOCS_URL="http://127.0.0.1:$DOCS_PORT/sql-workbench"
export AGENT_BROWSER_SESSION="verify-sqlwb-$RUN_ID"
mkdir -p "$ART"
```

Start the standalone dev server and the docs (Astro + ReallySimpleDocs) dev server as tracked processes:

```sh
npm run dev:component -- --host 127.0.0.1 --port "$PORT" --strictPort
npm run dev -- -- --host 127.0.0.1 --port "$DOCS_PORT" --ignore-lock
```

`npm run dev` first runs the asset sync (builds the standalone bundle and stages `sql-workbench.js`, fixtures, and `standalone.html` in `docs-site/public/`) and then `astro dev`. The second `--` forwards the flags through the nested npm script; `--ignore-lock` keeps `astro dev` in the foreground (it auto-backgrounds when it detects an agent) and skips its lock file.

In pi use the `process` tool: name the standalone server `verify-sqlwb-$RUN_ID` and the docs server `verify-sqlwb-docs-$RUN_ID`. In a plain shell append `&` and record PIDs. Done when the doctor check passes; poll it for up to 20 s. Drive only the instances this run started.

## Doctor

```sh
node .agents/skills/verify-sql-workbench/scripts/doctor.mjs --url "$VERIFY_URL" --docs-url "$DOCS_URL"
```

Read-only. Passes when the standalone dev server serves `standalone.html` from source, the docs dev server serves the ReallySimpleDocs landing, an embedded-demo docs page, the `/playground/` route, and the `standalone.html` redirect from source plus `sql-workbench.js`, the seed fixtures parse on both origins, `agent-browser` passes its offline doctor, and both ports are owned by this repo (standalone from the repo root; docs from the repo root or `docs-site/`). Run it first whenever a drive looks off.

## Drive

- Standalone page: snapshot unscoped (or `-s "body"`). Landing demo and docs page: scope an embedded bench with `-s ".wb-demo"`.
- Refs go stale after any DOM change; snapshot again after acting.
- `find role <role> <action> --name "<name>"` pierces the shadow root and matches by substring (`"Run query"` hits `▸ Run query`). Use a snapshot ref when a name is shared (for example `Remove` collides with `Remove table <name>`).
- `snapshot -i` omits `role="menuitem"` entries; get their refs from a full `snapshot` or use `find role menuitem click --name "..."`.
- Raw CSS reaches only light-DOM chrome (`#dataset-picker` on standalone; `#sidebar`, `#command-search`, `#page-actions-trigger` on docs pages). Read shadow state with `agent-browser eval`, e.g. `document.querySelector("sql-workbench").shadowRoot.querySelector("#statusbar").textContent` (docs pages: `document.querySelector(".wb-demo sql-workbench")`).
- `fill` replaces the editor content (select all, then type).
- Wait on an observable marker: `wait --fn` against statusbar, results, or verdict text. HMR keeps a socket open, so `networkidle` never settles.
- On docs pages, `scrollintoview ".wb-demo"` before clicking bench controls: the sticky header covers them.

Run one feature recipe at a time from the baseline in `features/README.md`. A recipe is done when every step's observable state matches and its artifacts are written.

## Evidence

Proof lives under `.pi/verify/runs/<run-id>/<feature>/`, named by feature id and step, and records the entry point used.

- Capture the action and the resulting state.
- UI proof: `agent-browser screenshot "$PWD/$ART/<feature>/<step>.png"` and `agent-browser snapshot -i > "$ART/<feature>/<step>.aria.txt"` (add `--json` for refs), plus the observed statusbar, result, or verdict text. Screenshot paths must be absolute; a relative path is treated as a CSS selector.
- Side-effect proof: re-observe after a reload for IndexedDB state, read the downloaded file, read URL, localStorage, and DOM for params and theme.
- Mocks: none. The only synthetic inputs are the CSV drop event (`import-csv`) and the verification host page (`docs-embed`), both named in their recipes.
- An unreachable path is reported with the attempted command and unmet precondition. Never count it verified through another path.

## Cleanup

```sh
agent-browser close --session "$AGENT_BROWSER_SESSION"
```

Stop both server processes this run started (`process` stop for `verify-sqlwb-$RUN_ID` and `verify-sqlwb-docs-$RUN_ID`, or kill the recorded PIDs). Remove `./verify-embed-host.html` and `./verify-problem-host.html` if a recipe copied them. Keep `$ART`; confirm the artifacts survive teardown.

## Helpers

- `scripts/doctor.mjs` — the Doctor check above.
- `scripts/embed-host.html` — host page copied into the repo root on the standalone origin by `features/docs-embed.md`.
- `scripts/problem-host.html` — full-mode problem bench copied into the repo root on the standalone origin by `features/graded-problem.md`.
- `scripts/save-download.sh <element-ref> <destination-path> [staged-name]` — saves an `agent-browser download` into the artifact tree; stages under `/tmp` because direct downloads to the repo filesystem fail here. Used by `features/journal.md` and `features/export-results.md`.
