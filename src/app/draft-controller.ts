import type { DraftStore } from "../bench-kit/draft";
import type { SqlEditor } from "../ui/sql-editor";

export interface DraftControllerOptions {
  editor: Pick<SqlEditor, "value" | "baseline" | "setValue" | "restoreDraft" | "onChange">;
  store: DraftStore | Promise<DraftStore>;
}

export interface DraftController {
  present(baseline: string): Promise<boolean>;
  dispose(): void;
}

export function createDraftController(options: DraftControllerOptions): DraftController {
  const { editor } = options;
  const store = Promise.resolve(options.store);
  let unsubscribe: (() => void) | undefined;

  return {
    async present(baseline) {
      const drafts = await store;
      const sql = await drafts.load(baseline);
      editor.setValue(baseline);
      unsubscribe = editor.onChange((origin) => {
        if (origin === "restore") return;
        if (origin === "programmatic") {
          void drafts.clear();
          return;
        }
        void drafts.save({ sql: editor.value, baseline: editor.baseline });
      });
      if (sql !== undefined) editor.restoreDraft(sql);
      return sql !== undefined;
    },
    dispose() {
      unsubscribe?.();
      unsubscribe = undefined;
    },
  };
}
