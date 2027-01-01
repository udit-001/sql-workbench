import { Bench } from "../bench-kit/bench";
import { createCsvTables } from "../bench-kit/csv-tables";
import { CsvWorker } from "../bench-kit/csv-worker";
import { EMPTY_DATASET } from "../bench-kit/dataset-state";
import { openDraftStore } from "../bench-kit/draft";
import { FixtureError, fetchDataset } from "../bench-kit/fixture";
import { resolveBootPrefill } from "../bench-kit/prefill";
import {
  recoveryDoneMessage,
  recoveryProgressMessage,
  type RecoveryReason,
} from "../bench-kit/recovery";
import { loadSchema } from "../bench-kit/schema";
import type { ThemeController } from "../bench-kit/theme-controller";
import { WasmEngine } from "../bench-kit/wasm/wasm-engine";
import { createBenchViews } from "../ui/bench-views";
import { createConfirmDialog } from "../ui/confirm-dialog";
import { createCsvImports } from "../ui/csv-imports";
import { createDatasetControls } from "../ui/dataset-controls";
import { DomUi } from "../ui/dom-ui";
import { createEmptyStateView } from "../ui/empty-state-view";
import { createJournalPanel } from "../ui/journal-panel";
import { createNewQueryControl } from "../ui/new-query-control";
import { createProblemSlot } from "../ui/problem-slot";
import { createQueryControls } from "../ui/query-controls";
import { createSchemaView } from "../ui/schema-view";
import { createSqlEditor } from "../ui/sql-editor";
import { createTablePreviewModal } from "../ui/table-preview-modal";
import { createTidyControl } from "../ui/tidy-control";
import type { MountOptions, WorkbenchHandle } from "./contracts";
import { createDatasetController } from "./dataset-controller";
import { createDraftController } from "./draft-controller";
import { createQueryController } from "./query-controller";
import { createSessionState } from "./session-state";

const EMPTY_STATE_SAMPLE = "ecommerce";

export interface BenchSessionOptions {
  host: HTMLElement;
  opts: MountOptions;
  $: <T extends HTMLElement>(id: string) => T;
  theme: ThemeController;
}

export interface BenchSession extends WorkbenchHandle {
  boot(): Promise<void>;
}

export function createBenchSession(options: BenchSessionOptions): BenchSession {
  const { host, opts, $, theme } = options;
  const engine = WasmEngine.spawn();
  const csv = CsvWorker.spawn();

  const editorTextarea = $<HTMLTextAreaElement>("editor");
  const resetButton = $<HTMLButtonElement>("reset-btn");
  const newQueryButton = $<HTMLButtonElement>("new-query-btn");
  const runButton = $<HTMLButtonElement>("run-btn");
  const checkButton = $<HTMLButtonElement>("check-btn");

  const emptyStateView = createEmptyStateView(host, $("empty-state"));
  const editor = createSqlEditor(
    editorTextarea,
    $("highlight-layer"),
    $("highlight-code"),
  );
  const tidyControl = createTidyControl({
    button: $<HTMLButtonElement>("tidy-btn"),
    label: $("tidy-label"),
    note: $("tidy-note"),
    editor,
  });
  let resultsPresent = false;
  let syncNewQuery: () => void = () => {};
  const ui = new DomUi(
    runButton,
    $("results"),
    $("statusbar"),
    $("verdict"),
    () => schema.context(),
    checkButton,
    (present) => {
      resultsPresent = present;
      emptyStateView.setResultsPresent(present);
      syncNewQuery();
    },
    $("results-export-slot"),
    () => editor.value.trim().length > 0,
  );
  ui.setBlocked(true);
  const disposeEditorChange = editor.onChange(() => ui.syncAvailability());
  const bench = new Bench(engine, ui);
  const newQueryControl = createNewQueryControl({
    button: newQueryButton,
    editor,
    hasResults: () => resultsPresent,
    clearResults: () => ui.clearResults(),
    clearVerdict: () => bench.clearVerdict(),
    setStatus: (message) => ui.setStatus(message),
    focusEditor: () => editorTextarea.focus(),
  });
  syncNewQuery = newQueryControl.sync;
  const problem = createProblemSlot({
    bench,
    promptElement: $("problem-prompt"),
    checkButton,
    checkHint: $("check-hint"),
    editor,
    showBootError: (message) => ui.showBootError(message),
    test: opts.test,
    prompt: opts.prompt,
    title: opts.title,
    concept: opts.concept,
    starter: opts.sql,
  });
  const state = createSessionState({
    setStatus: (message) => ui.setStatus(message),
    notice: () => imports.notice(),
  });
  const drafts = createDraftController({
    editor,
    store: openDraftStore(opts.namespace),
  });
  const journal = createJournalPanel({
    namespace: opts.namespace,
    list: $("history-list"),
    count: $("history-count"),
    empty: $("history-empty"),
    exportButton: $<HTMLButtonElement>("export-btn"),
    datasetId: () => state.dataset.current.id,
    onEvent: opts.onEvent,
  });

  let recovering = false;
  async function recoverEngine(reason: RecoveryReason = "crash"): Promise<void> {
    if (recovering) return;
    recovering = true;
    let blocked = false;
    try {
      await state.serializeDataChange(async () => {
        if (!engine.dead) return;
        ui.setBlocked(true);
        blocked = true;
        ui.setStatus(recoveryProgressMessage(reason));
        engine.respawn();
        if (engine.isDisposed || engine.dead) throw new Error("engine could not restart");
        await state.dataset.reset(engine);
        await imports.restore();
        await schema.refresh();
        bench.markSeeded();
        state.setStatusWithNotice(recoveryDoneMessage(reason));
      });
    } catch (err) {
      console.error("[sql-workbench] engine recovery failed", err);
      ui.showBootError("The database engine failed — reload the page to restart it.");
    } finally {
      recovering = false;
      if (blocked) ui.setBlocked(false);
    }
  }

  const tablePreview = createTablePreviewModal(
    {
      overlay: $("preview-overlay"),
      title: $("preview-title"),
      meta: $("preview-meta"),
      body: $("preview-body"),
      closeButton: $<HTMLButtonElement>("preview-close"),
    },
    engine,
  );

  const views = createBenchViews({
    host,
    $,
    onHistoryView: () => journal.refreshLabels(),
    onDiagramView: () => schema.activateDiagram(),
  });

  const tables = createCsvTables({
    engine,
    csv,
    namespace: opts.namespace,
    datasetId: () => state.dataset.current.id,
    recordEvent: journal.recordEvent,
    refreshSchema: () => schema.refresh(),
  });

  const schema = createSchemaView({
    engine,
    schemaPanelContainer: $("schema-panel"),
    diagramContainer: $("diagram-pane"),
    insertIdentifier: (identifier) => editor.insertIdentifier(identifier),
    previewTable: (table) => void tablePreview.open(table),
    findImport: (name) => tables.find(name),
    removeImport: (name) => imports.remove(name),
    getDatasetTitle: () => state.dataset.current.title,
    isDiagramView: () => host.dataset.view === "diagram",
    onStateChange: (state) => {
      emptyStateView.setTableCount(state.tableCount);
      opts.onStateChange?.(state);
    },
  });

  const confirmDialog = createConfirmDialog({
    overlay: $("confirm-overlay"),
    title: $("confirm-title"),
    message: $("confirm-message"),
    cancelButton: $<HTMLButtonElement>("confirm-cancel"),
    okButton: $<HTMLButtonElement>("confirm-ok"),
  });

  const imports = createCsvImports({
    host,
    analyzer: csv,
    modalElements: {
      overlay: $("import-overlay"),
      fileMeta: $("import-filemeta"),
      preview: $("import-preview"),
      nameInput: $<HTMLInputElement>("import-name"),
      delimiterSelect: $<HTMLSelectElement>("import-delimiter"),
      headerCheckbox: $<HTMLInputElement>("import-header"),
      importButton: $<HTMLButtonElement>("import-go"),
      cancelButton: $<HTMLButtonElement>("import-cancel"),
      cancelAllButton: $<HTMLButtonElement>("import-cancel-all"),
      errorBox: $("import-error"),
    },
    importButton: $<HTMLButtonElement>("import-btn"),
    editor,
    state,
    tables,
    selectView: (view) => views.select(view),
    recoverEngine: () => recoverEngine(),
    hasSampleDataset: () => state.dataset.current.id !== EMPTY_DATASET.id,
    clearDataset: () => data.clearDataset(),
    clearResults: () => ui.clearResults(),
  });

  const query = createQueryController({
    engine,
    bench,
    ui,
    problem,
    attempts: journal.attempts,
    schema,
    views,
    recoverEngine,
  });
  const queryControls = createQueryControls({
    host,
    editor,
    runButton,
    checkButton,
    activeAction: () => ui.activeAction(),
    isModalOpen: () => imports.isModalOpen(),
    hasProblem: () => problem.current() !== null,
    run: (sql) => void query.run(sql).catch(() => {}),
    check: (sql) => void query.checkAnswer(sql).catch(() => {}),
    stop: query.stop,
  });

  const datasetControls = createDatasetControls({
    datasetChip: $("dataset-chip"),
    resetButton,
    cardResetButton: $<HTMLButtonElement>("card-reset-btn"),
    emptyLoadButton: $("empty-load-sample"),
    onReset: () => void data.reset(),
    onEmptyLoad: () => {
      void data.setDataset(EMPTY_STATE_SAMPLE).catch((err: unknown) => {
        console.error("[sql-workbench] sample load failed", err);
        state.setStatus((err as Error)?.message ?? String(err));
      });
    },
  });
  datasetControls.setResetAvailable(bench.dirtySinceSeed);
  bench.onDirtyChange((dirty) => datasetControls.setResetAvailable(dirty));
  const data = createDatasetController({
    engine,
    state,
    bench,
    editor,
    problem,
    ui,
    controls: datasetControls,
    imports,
    schema,
    confirmSwitch: (prompt) => confirmDialog.ask(prompt),
    recordEvent: journal.recordEvent,
    recoverEngine: () => recoverEngine(),
  });

  async function boot(): Promise<void> {
    ui.setStatus("Loading SQL engine…");
    await state.serializeDataChange(async () => {
      try {
        if (opts.dataset) {
          const fixture = await fetchDataset(opts.dataset);
          await data.loadDataset(fixture.id, fixture.title, [fixture.sql]);
        } else {
          await engine.load([]);
          await imports.restore();
          await schema.refresh();
        }

        const tables = await loadSchema(engine);
        const restored = await drafts.present(resolveBootPrefill(opts.sql, tables[0]?.name));
        if (restored) state.setStatusWithNotice("Restored your unfinished query");
        else if (imports.notice()) ui.setStatus(imports.notice());
        else ui.setStatus("Ready");

        await journal.refresh();
        if (opts.autofocus && document.activeElement === document.body) {
          editorTextarea.focus({ preventScroll: true });
        }
        ui.setBlocked(false);
      } catch (err) {
        console.error("[sql-workbench]", err);
        if (err instanceof FixtureError) {
          ui.showBootError(err.message);
        } else {
          ui.showBootError(
            `Setup failed: ${(err as Error)?.message ?? String(err)} — ask your teacher to check the setup.`,
          );
        }
      }
    });
  }

  return {
    boot,
    async run(sql, runOpts) {
      editor.setValue(sql, { clearCaret: true });
      return query.run(sql, runOpts?.actor ?? "learner");
    },
    setProblem(next) {
      problem.set(next);
    },
    problem: () => problem.current(),
    async runGraded(sql, runOpts) {
      const actor = runOpts?.actor ?? "learner";
      return query.runGraded(sql, actor);
    },
    reset: () => data.reset(),
    setDataset: (ref) => data.setDataset(ref),
    clearDataset: () => data.clearDataset(),
    exportMarkdown: () => journal.exportMarkdown(),
    events: () => journal.events(),
    setTheme(t) {
      theme.set(t);
    },
    followHost() {
      theme.followHost();
    },
    get tableCount() {
      return schema.tableCount;
    },
    dispose() {
      theme.dispose();
      drafts.dispose();
      disposeEditorChange();
      tidyControl.dispose();
      newQueryControl.dispose();
      queryControls.dispose();
      datasetControls.dispose();
      views.dispose();
      imports.dispose();
      confirmDialog.dispose();
      tablePreview.dispose();
      emptyStateView.dispose();
      host.classList.remove("bench", "dragging");
      delete host.dataset.theme;
      delete host.dataset.mode;
      delete host.dataset.view;
      host.innerHTML = "";
      engine.dispose();
      csv.dispose();
    },
  };
}
