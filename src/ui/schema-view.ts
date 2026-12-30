import { createCoalescedQueue } from "../bench-kit/coalesced-queue";
import { createEmptyStateTracker } from "../bench-kit/empty-state";
import type { Engine } from "../bench-kit/engine";
import type { ImportedTable } from "../bench-kit/csv-store";
import { layoutTables, loadRelations, loadSchema, type SchemaTable } from "../bench-kit/schema";
import { DiagramPane } from "./diagram";
import { SchemaPanel } from "./schema-panel";

export interface SchemaViewOptions {
  engine: Engine;
  schemaPanelContainer: HTMLElement;
  diagramContainer: HTMLElement;
  emptyState: HTMLElement;
  insertIdentifier(identifier: string): void;
  findImport(name: string): ImportedTable | undefined;
  removeImport(name: string): void | Promise<void>;
  getDatasetTitle(): string;
  isDiagramView(): boolean;
  onStateChange?: ((state: { tableCount: number }) => void) | undefined;
}

export interface SchemaView {
  readonly tableCount: number;
  context(): { tables: string[]; columns: string[] };
  refresh(): Promise<void>;
  activateDiagram(): void;
}

export function createSchemaView(options: SchemaViewOptions): SchemaView {
  const { engine } = options;
  const schemaPanel = new SchemaPanel(
    options.schemaPanelContainer,
    options.insertIdentifier,
    options.removeImport,
  );
  const diagramPane = new DiagramPane(options.diagramContainer, options.insertIdentifier);

  const emptyStateTracker = createEmptyStateTracker();

  function updateEmptyState(count: number): void {
    if (!emptyStateTracker.apply(count)) return;
    options.emptyState.hidden = count > 0;
    options.onStateChange?.({ tableCount: count });
  }

  let schemaContext: { tables: string[]; columns: string[] } = { tables: [], columns: [] };

  const schemaRefreshes = createCoalescedQueue();
  let pending: {
    promise: Promise<void>;
    resolve: () => void;
    reject: (reason: unknown) => void;
  } | null = null;

  function refresh(): Promise<void> {
    if (!pending) {
      let resolve!: () => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      pending = { promise, resolve, reject };
    }
    const request = pending;
    schemaRefreshes.push(async () => {
      if (pending === request) pending = null;
      try {
        const title = options.getDatasetTitle();
        await renderSchema(await loadSchema(engine), title);
        request.resolve();
      } catch (err) {
        console.error("[sql-workbench] schema refresh failed", err);
        request.reject(err);
      }
    });
    return request.promise;
  }

  /* The diagram renders lazily: SVG text measurement returns 0 inside a
     display:none pane, so we draw on first activation and re-draw when a
     newer schema exists. */
  const diagramState: { dirty: boolean; tables: SchemaTable[] } = {
    dirty: true,
    tables: [],
  };

  async function renderDiagramNow(): Promise<void> {
    try {
      const relations = await loadRelations(engine);
      diagramPane.render(layoutTables(diagramState.tables, relations), relations);
      diagramState.dirty = false;
    } catch (err) {
      console.error("[sql-workbench] diagram failed", err);
    }
  }

  async function renderSchema(tables: SchemaTable[], datasetTitle: string): Promise<void> {
    const merged = tables.map((table) => {
      const record = options.findImport(table.name);
      return record
        ? { ...table, yours: true, yoursTitle: `${record.filename} · saved in this browser` }
        : table;
    });
    schemaPanel.render(merged, datasetTitle);
    diagramState.tables = merged;
    schemaContext = {
      tables: merged.map((t) => t.name),
      columns: merged.flatMap((t) => t.columns.map((c) => c.name)),
    };
    diagramState.dirty = true;
    updateEmptyState(tables.length);
    if (options.isDiagramView()) await renderDiagramNow();
  }

  return {
    get tableCount() {
      return emptyStateTracker.tableCount;
    },
    context: () => schemaContext,
    refresh,
    activateDiagram(): void {
      if (!diagramState.dirty) return;
      void renderDiagramNow();
    },
  };
}
