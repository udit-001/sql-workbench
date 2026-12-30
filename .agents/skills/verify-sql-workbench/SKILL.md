---
name: verify-sql-workbench
description: Prove sql-workbench behavior end to end in a real browser with agent-browser (screenshots, ARIA snapshots, side-effect checks). Use to verify a sql-workbench change or bug fix when unit tests cannot see it.
---

# Verify sql-workbench

Drive the real app through `agent-browser`; no internal setters or test-only hooks. Read `features/README.md` before driving. Prerequisite: `agent-browser` with Chromium (`npm i -g agent-browser && agent-browser install`).

## Launch

Isolate each run with its own port, browser session, and artifact directory. The app keeps all state client-side, so runs do not collide.

```sh
export RUN_ID="$(date +%Y%m%d-%H%M%S)-$$"
export ART=".pi/verify/runs/$RUN_ID"
export PORT=4310
export VERIFY_URL="http://127.0.0.1:$PORT"
export AGENT_BROWSER_SESSION="verify-sqlwb-$RUN_ID"
mkdir -p "$ART"
```

Start the dev server as a tracked process and record its PID:

```sh
npm run dev -- --host 127.0.0.1 --port "$PORT" --strictPort
```

In pi use the `process` tool (name it `verify-sqlwb-$RUN_ID`); in a plain shell append `& echo $! > "$ART/vite.pid"`. Done when the doctor check passes; poll it for up to 20 s. Drive only the instance this run started.

## Doctor

```sh
node .agents/skills/verify-sql-workbench/scripts/doctor.mjs --url "$VERIFY_URL"
```

Read-only. Passes when the dev server serves the standalone and docs pages from source, both seed fixtures parse, `agent-browser` passes its offline doctor, and the port's listener runs from this repo root. Run it first whenever a drive looks off.

## Drive

Scope every snapshot to one bench: `agent-browser snapshot -i -s "sql-workbench"` on the standalone page, `-s "#<bench-id>"` on the docs page. Refs go stale after any DOM change; snapshot again after acting. `find role <role> <action> --name "<accessible name>"` pierces the shadow root; raw CSS reaches only light-DOM chrome (`#dataset-picker`, `#theme-toggle`, `#nav-menu summary`, `pre[data-copy]`). Read shadow state with `agent-browser eval`, e.g. `document.querySelector("sql-workbench").shadowRoot.querySelector("#statusbar").textContent`. Wait on an observable marker (`wait --fn` against statusbar, results, or verdict text); HMR keeps a socket open, so `networkidle` is not a readiness signal. On the docs page, `scrollintoview` the bench first: the sticky header covers buttons.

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

Stop the server process this run started (`process` stop, or `kill "$(cat "$ART/vite.pid")"`). Remove `./verify-embed-host.html` and `./verify-problem-host.html` if a recipe copied them. Keep `$ART`; confirm the artifacts survive teardown.

## Helpers

- `scripts/doctor.mjs` — the Doctor check above.
- `scripts/embed-host.html` — host page copied into the repo root by `features/docs-embed.md`.
- `scripts/problem-host.html` — full-mode problem bench copied into the repo root by `features/graded-problem.md`.
- `scripts/save-download.sh <element-ref> <destination-path> [staged-name]` — saves an `agent-browser download` into the artifact tree; stages under `/tmp` because direct downloads to the repo filesystem fail here. Used by `features/journal.md`.
