/**
 * The bench application behind the mount seam (component + standalone
 * share one implementation). `mount(host, opts)` builds the entire bench
 * DOM inside `host` (a shadow root's wrapper, or a plain container),
 * wires every module, and returns a small control handle.
 *
 * What the caller must provide: a host element and optional dataset /
 * mode / theme / storage-namespace choices. Everything else — engine,
 * journal, schema, CSV, export — is internal.
 */
import styles from "./styles.css?inline";
import type { MountOptions, WorkbenchHandle } from "./app/contracts";
import { createBenchSession } from "./app/bench-session";
import { createThemeController } from "./bench-kit/theme-controller";

/** The bench's DOM — moved verbatim from index.html; ids are the internal
    wiring contract between this template and mount(). */
export const BENCH_TEMPLATE = `
<header class="top">
  <span class="name">sql-workbench</span>
  <span class="chip" id="dataset-chip" hidden></span>
  <button class="ghost" part="reset-button" id="reset-btn" title="Reset to an empty database — saved CSV imports stay"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.745L3 8"/><path d="M3 3v5h5"/></svg>Reset data</button>
  <span class="spacer"></span>
  <button class="ghost" id="import-btn" style="font-size:.75rem" title="Load your own CSV file and query it like any table">↑ Import CSV</button>
  <button class="iconbtn" id="theme-toggle" aria-label="Toggle light or dark theme" title="Theme">
    <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="16" height="16"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
    <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="16" height="16"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
  </button>
</header>

<!-- Mobile-only view switcher (spec user story 17) -->
<nav class="seg" aria-label="Bench sections">
  <button type="button" data-seg="schema">Schema</button>
  <button type="button" data-seg="query" class="on">Query</button>
  <button type="button" data-seg="results">Results</button>
  <button type="button" data-seg="diagram">Diagram</button>
  <button type="button" data-seg="history">History</button>
</nav>

<div class="shell">
  <aside class="schema" part="schema" id="schema-panel" aria-labelledby="schema-label"></aside>

  <section class="main">
    <div class="ed-tools">
      <button class="run" part="run-button" id="run-btn">▸ Run query</button>
      <button class="check" part="check-button" id="check-btn" hidden title="Check your answer against the original data">Check answer</button>
      <button class="ghost tidy" type="button" id="tidy-btn" title="Put each part of the query on its own line and uppercase keywords. Does not run the query."><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/></svg><span id="tidy-label">Tidy SQL</span></button>
      <button class="ghost" type="button" id="new-query-btn" title="Clear the query and results — keeps your data and history."><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/></svg>New query</button>
      <span class="tidy-note" id="tidy-note" role="status" aria-live="polite"></span>
      <button class="ghost" part="reset-button" type="button" id="card-reset-btn" title="Reset to an empty database — saved CSV imports stay">Reset data</button>
      <span class="spacer"></span>
      <span class="kbd-hint"><kbd id="modkey">Ctrl</kbd>+<kbd>Enter</kbd> to run<span id="check-hint" hidden> · <kbd id="modkey-check">Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> to check</span></span>
    </div>

    <div class="problem" id="problem-prompt" hidden aria-live="polite"></div>

    <div class="editor-wrap" id="editor-wrap">
      <pre class="highlight-layer" id="highlight-layer" aria-hidden="true"><code class="highlight-code" id="highlight-code"></code></pre>
      <textarea
        part="editor" id="editor"
        class="editor"
        spellcheck="false"
        aria-label="SQL query"
        placeholder="Type SQL, then press Ctrl+Enter…"
      ></textarea>
    </div>

    <div class="verdict" id="verdict" hidden aria-live="polite"></div>

    <div class="tabs">
      <div class="tabs-list" role="tablist">
        <button class="tab on" id="tab-results" role="tab" aria-selected="true">Results</button>
        <button class="tab" id="tab-diagram" role="tab" aria-selected="false">Diagram</button>
        <button class="tab" id="tab-history" role="tab" aria-selected="false">History <span id="history-count"></span></button>
      </div>
      <span class="tabs-actions" id="results-export-slot"></span>
    </div>

    <section part="results" id="results" class="pane on pane-results" aria-live="polite" aria-label="Query results"></section>

    <section part="diagram" id="diagram-pane" class="pane diagram" aria-label="Database diagram"></section>

    <section part="history" id="history-pane" class="pane jr" aria-label="Run history">
      <div class="jr-tools">
        <button class="ghost" id="export-btn" title="Download your runs as Markdown — paste it into any chat">↓ Export Markdown</button>
      </div>
      <div id="history-list"></div>
      <div class="jr-note" id="history-empty">No runs yet — press Ctrl+Enter to run a query.</div>
    </section>

    <div class="empty-state" id="empty-state" hidden>
      <div class="empty-title">Get started</div>
      <div class="empty-hint">Write a CREATE TABLE statement and press Run, or</div>
      <button class="empty-cta" id="empty-load-sample">Load sample dataset</button>
    </div>

    <footer class="statusbar" part="statusbar" id="statusbar" aria-live="polite">Ready</footer>
  </section>
</div>

<div class="overlay" id="import-overlay">
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
    <header><h2 id="import-title">Import CSV</h2></header>
    <div class="body">
      <div class="filemeta" id="import-filemeta">Reading file…</div>
      <div class="preview-wrap"><table class="preview-table" id="import-preview"></table></div>
      <div class="frow">
        <label for="import-name">Table name</label>
        <input type="text" id="import-name" spellcheck="false" />
        <span class="kbd-hint">from filename — edit if you like</span>
      </div>
      <div class="frow">
        <label for="import-delimiter">Delimiter</label>
        <select id="import-delimiter">
          <option value="," selected>comma ( , )</option>
          <option value=";">semicolon ( ; )</option>
          <option value="\\t">tab</option>
        </select>
        <label class="chk"><input type="checkbox" id="import-header" checked /> First row holds column names</label>
      </div>
      <div class="drop-hint">…or drop a .csv anywhere on the bench</div>
      <div class="boot-error" id="import-error" hidden></div>
    </div>
    <footer>
      <button class="ghost" id="import-cancel-all" hidden>Cancel all</button>
      <button class="ghost" id="import-cancel">Cancel</button>
      <button class="run" id="import-go">Import</button>
    </footer>
  </div>
</div>

<div class="overlay" id="confirm-overlay">
  <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
    <header><h2 id="confirm-title"></h2></header>
    <div class="body">
      <p class="confirm-message" id="confirm-message"></p>
    </div>
    <footer>
      <button type="button" class="ghost" id="confirm-cancel">Cancel</button>
      <button type="button" class="run" id="confirm-ok">Discard and switch</button>
    </footer>
  </div>
</div>

<div class="overlay" id="preview-overlay">
  <div class="modal preview-modal" role="dialog" aria-modal="true" aria-labelledby="preview-title">
    <header><h2 id="preview-title"></h2></header>
    <div class="body">
      <div class="filemeta" id="preview-meta"></div>
      <div class="preview-wrap preview-data" id="preview-body"></div>
    </div>
    <footer>
      <button type="button" class="ghost" id="preview-close">Close</button>
    </footer>
  </div>
</div>
`.trim();

export type { MountOptions, WorkbenchHandle, WorkbenchRunOptions } from "./app/contracts";

export function mount(host: HTMLElement, opts: MountOptions = {}): WorkbenchHandle {
  host.classList.add("bench");
  host.dataset.view = "query";
  host.innerHTML = BENCH_TEMPLATE;

  const root: ParentNode = host;
  const $ = <T extends HTMLElement>(id: string): T => {
    const el = root.querySelector(`#${id}`);
    if (!el) throw new Error(`missing #${id} — BENCH_TEMPLATE out of sync with mount()`);
    return el as T;
  };

  /* Theme: follows the host until explicitly set (LEARN-224-safe).
     Controller lives in bench-kit -- see theme-controller.ts. */
  const theme = createThemeController((t) => {
    host.dataset.theme = t;
  }, { initialExplicit: opts.theme ?? null });

  $("theme-toggle").addEventListener("click", () => {
    theme.set(host.dataset.theme === "dark" ? "light" : "dark", { temporary: true });
  });

  /* ⌘ on Apple platforms, Ctrl elsewhere. */
  {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
        ?.platform ?? navigator.platform;
    if (/Mac|iPhone|iPad/i.test(platform)) {
      $("modkey").textContent = "⌘";
      $("modkey-check").textContent = "⌘";
    }
  }

  /* Card mode (LEARN-205): embedded drill variant — chrome hides via CSS. */
  if (opts.mode === "card") host.dataset.mode = "card";

  // Boot is async (fixture fetch, seeding, introspection) but mount() is
  // sync (custom elements connect synchronously). Failures fail loud:
  // console + visible panel.
  const session = createBenchSession({ host, opts, $, theme });
  void session.boot();
  return session;
}
