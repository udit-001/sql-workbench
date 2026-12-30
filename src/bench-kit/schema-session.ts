import { createCoalescedQueue } from "./coalesced-queue";
import type { ImportedTable } from "./csv-store";
import { createEmptyStateTracker } from "./empty-state";
import type { Engine } from "./engine";
import {
  layoutTables,
  loadRelations,
  loadSchema,
  type DiagramNode,
  type Relation,
  type SchemaTable,
} from "./schema";

export interface SchemaRenderer {
  renderSchema(tables: SchemaTable[], datasetTitle: string): void;
  renderDiagram(nodes: DiagramNode[], relations: Relation[]): void;
  setEmpty(empty: boolean): void;
}

export interface SchemaSessionOptions {
  engine: Engine;
  renderer: SchemaRenderer;
  findImport(name: string): ImportedTable | undefined;
  getDatasetTitle(): string;
  isDiagramView(): boolean;
  onStateChange?: ((state: { tableCount: number }) => void) | undefined;
}

export interface SchemaSession {
  readonly tableCount: number;
  context(): { tables: string[]; columns: string[] };
  refresh(): Promise<void>;
  activateDiagram(): void;
}

export function createSchemaSession(options: SchemaSessionOptions): SchemaSession {
  const { engine, renderer } = options;
  const emptyStateTracker = createEmptyStateTracker();

  function updateEmptyState(count: number): void {
    if (!emptyStateTracker.apply(count)) return;
    renderer.setEmpty(count === 0);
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

  /* SVG text measurement returns 0 inside a display:none pane. */
  const diagramState: { dirty: boolean; tables: SchemaTable[] } = {
    dirty: true,
    tables: [],
  };

  async function renderDiagramNow(): Promise<void> {
    try {
      const relations = await loadRelations(engine);
      renderer.renderDiagram(layoutTables(diagramState.tables, relations), relations);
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
    renderer.renderSchema(merged, datasetTitle);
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
