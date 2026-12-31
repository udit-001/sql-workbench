import type { ImportedTable } from "../bench-kit/csv-store";
import type { Engine } from "../bench-kit/engine";
import type { SchemaTable } from "../bench-kit/schema";
import { createSchemaSession, type SchemaSession } from "../bench-kit/schema-session";
import { DiagramPane } from "./diagram";
import { SchemaPanel } from "./schema-panel";

export interface SchemaViewOptions {
  engine: Engine;
  schemaPanelContainer: HTMLElement;
  diagramContainer: HTMLElement;
  insertIdentifier(identifier: string): void;
  previewTable(table: SchemaTable): void;
  findImport(name: string): ImportedTable | undefined;
  removeImport(name: string): void | Promise<void>;
  getDatasetTitle(): string;
  isDiagramView(): boolean;
  onStateChange?: ((state: { tableCount: number }) => void) | undefined;
}

export type SchemaView = SchemaSession;

export function createSchemaView(options: SchemaViewOptions): SchemaView {
  const schemaPanel = new SchemaPanel(
    options.schemaPanelContainer,
    options.insertIdentifier,
    options.removeImport,
    options.previewTable,
  );
  const diagramPane = new DiagramPane(options.diagramContainer, options.insertIdentifier);

  return createSchemaSession({
    engine: options.engine,
    renderer: {
      renderSchema: (tables, datasetTitle) => schemaPanel.render(tables, datasetTitle),
      renderDiagram: (nodes, relations) => diagramPane.render(nodes, relations),
    },
    findImport: options.findImport,
    getDatasetTitle: options.getDatasetTitle,
    isDiagramView: options.isDiagramView,
    onStateChange: options.onStateChange,
  });
}
