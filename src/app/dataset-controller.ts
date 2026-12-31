import type { Bench } from "../bench-kit/bench";
import type { CsvTables } from "../bench-kit/csv-tables";
import { EMPTY_DATASET, type DatasetLoader } from "../bench-kit/dataset-state";
import type { Engine } from "../bench-kit/engine";
import { fetchDataset } from "../bench-kit/fixture";
import type { WorkbenchEvent } from "../bench-kit/journal";
import { starterQuery } from "../bench-kit/prefill";
import { loadSchema } from "../bench-kit/schema";
import type { SchemaSession } from "../bench-kit/schema-session";
import { buildSwitchPrompt, type SwitchPrompt } from "../bench-kit/switch-prompt";
import { WorkerRpcError } from "../bench-kit/wasm/worker-rpc";
import type { DatasetControls } from "../ui/dataset-controls";
import type { UiFeedback } from "../ui/dom-ui";
import type { ProblemSlot } from "../ui/problem-slot";
import type { SqlEditor } from "../ui/sql-editor";
import type { SessionState } from "./session-state";

const EMPTY_TITLE = "no sample data";

export interface DatasetControllerOptions {
  engine: Engine & DatasetLoader & { readonly dead: boolean };
  state: SessionState;
  bench: Pick<Bench, "markSeeded" | "dirtySinceSeed">;
  editor: SqlEditor;
  problem: ProblemSlot;
  ui: Pick<UiFeedback, "showBootError" | "clearResults">;
  controls: Pick<DatasetControls, "showDataset" | "hideDataset" | "setResetBusy">;
  imports: Pick<CsvTables, "restore" | "discard" | "names">;
  schema: Pick<SchemaSession, "refresh">;
  confirmSwitch(prompt: SwitchPrompt): Promise<boolean>;
  recordEvent(event: WorkbenchEvent): Promise<void>;
  recoverEngine(): Promise<void>;
}

export interface DatasetController {
  loadDataset(
    id: string,
    title: string,
    statements: string[],
    options?: { starterQuery?: string },
  ): Promise<void>;
  setDataset(ref: string): Promise<string>;
  clearDataset(): Promise<boolean>;
  reset(): Promise<void>;
}

export function createDatasetController(options: DatasetControllerOptions): DatasetController {
  const { engine, state, bench, editor, problem, ui, controls, imports, schema } = options;
  const { dataset } = state;

  async function loadDataset(
    id: string,
    title: string,
    statements: string[],
    loadOptions?: { starterQuery?: string },
  ): Promise<void> {
    await dataset.load(engine, { id, title, seedStatements: statements });
    await imports.restore();
    await schema.refresh();
    controls.showDataset(title);
    if (loadOptions?.starterQuery) {
      editor.setValue(loadOptions.starterQuery);
    }
  }

  async function confirmSwitchTo(target: string): Promise<boolean> {
    const prompt = buildSwitchPrompt(target, {
      dataChanged: bench.dirtySinceSeed,
      sqlEdited: editor.modified,
      importedTables: imports.names(),
    });
    if (!prompt) return true;
    return options.confirmSwitch(prompt);
  }

  async function setDataset(ref: string): Promise<string> {
    const fixture = await fetchDataset(ref);
    return state.serializeDataChange(async () => {
      if (!(await confirmSwitchTo(fixture.title))) return dataset.current.id;
      await imports.discard();
      return switchDataset({
        load: async () => {
          await dataset.load(engine, {
            id: fixture.id,
            title: fixture.title,
            seedStatements: [fixture.sql],
          });
          controls.showDataset(fixture.title);
        },
        fixtureId: fixture.id,
        loaded: `Loaded ${fixture.title}`,
        subject: fixture.title,
      });
    });
  }

  async function clearDataset(): Promise<boolean> {
    return state.serializeDataChange(async () => {
      if (!(await confirmSwitchTo(EMPTY_TITLE))) return false;
      await imports.discard();
      await switchDataset({
        load: async () => {
          await dataset.load(engine, EMPTY_DATASET);
          controls.hideDataset();
        },
        fixtureId: EMPTY_DATASET.id,
        loaded: "Switched to no sample data",
        subject: "the empty database",
      });
      return true;
    });
  }

  async function switchDataset(step: {
    load: () => Promise<void>;
    fixtureId: string;
    loaded: string;
    subject: string;
  }): Promise<string> {
    const previous = dataset.current;
    try {
      await step.load();
      await schema.refresh();
      ui.clearResults();
      const tables = await loadSchema(engine);
      problem.set(null);
      editor.setValue(starterQuery(tables[0]?.name));
      bench.markSeeded();
      await options.recordEvent({
        id: crypto.randomUUID(),
        type: "dataset-reset",
        ts: Date.now(),
        fixture: step.fixtureId,
      });
      state.setStatusWithNotice(step.loaded);
      return step.fixtureId;
    } catch (err) {
      console.error("[sql-workbench] dataset switch failed", err);
      if (engine.dead || err instanceof WorkerRpcError) {
        ui.showBootError("The database engine failed — reload the page to restart it.");
      } else if (dataset.current === previous) {
        state.setStatus(`Could not load ${step.subject} — still on the previous dataset`);
      } else {
        state.setStatus(`Could not finish setting up ${step.subject} — see console`);
      }
      throw err;
    }
  }

  async function reset(): Promise<void> {
    let engineFailed = false;
    try {
      await state.serializeDataChange(async () => {
        if (!bench.dirtySinceSeed) {
          state.setStatus("Data is already fresh — nothing to restore");
          return;
        }
        controls.setResetBusy(true);
        try {
          await dataset.reset(engine);
          await imports.restore();
          await schema.refresh();
          ui.clearResults();
          bench.markSeeded();
          await options.recordEvent({
            id: crypto.randomUUID(),
            type: "dataset-reset",
            ts: Date.now(),
            fixture: dataset.current.id,
          });
          state.setStatusWithNotice("Sample data restored");
        } catch (err) {
          console.error("[sql-workbench] reset failed", err);
          if (engine.dead || err instanceof WorkerRpcError) {
            engineFailed = true;
            return;
          }
          state.setStatus("Reset failed — see console");
        }
      });
      if (engineFailed) await options.recoverEngine();
    } finally {
      controls.setResetBusy(false);
    }
  }

  return { loadDataset, setDataset, clearDataset, reset };
}
