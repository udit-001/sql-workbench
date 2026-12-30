import { DatasetState } from "../bench-kit/dataset-state";

export interface SessionStateOptions {
  setStatus(message: string): void;
  notice(): string;
}

export interface SessionState {
  readonly dataset: DatasetState;
  serializeDataChange<T>(change: () => Promise<T>): Promise<T>;
  setStatus(message: string): void;
  setStatusWithNotice(message: string): void;
}

export function createSessionState(options: SessionStateOptions): SessionState {
  const dataset = new DatasetState();
  let pending: Promise<unknown> = Promise.resolve();

  return {
    dataset,
    serializeDataChange(change) {
      const next = pending.then(change);
      pending = next.catch(() => {});
      return next;
    },
    setStatus(message) {
      options.setStatus(message);
    },
    setStatusWithNotice(message) {
      options.setStatus([message, options.notice()].filter(Boolean).join(". "));
    },
  };
}
