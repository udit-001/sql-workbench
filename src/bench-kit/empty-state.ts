/**
 * Tracks the table count the UI has applied. The first observation always
 * applies — even 0 — so an empty first boot reveals the "Load sample
 * dataset" state instead of returning early on the default 0.
 */
export interface EmptyStateTracker {
  readonly tableCount: number;
  /** True when this count differs from the last applied one. */
  apply(count: number): boolean;
}

export function createEmptyStateTracker(): EmptyStateTracker {
  let last: number | null = null;
  return {
    get tableCount() {
      return last ?? 0;
    },
    apply(count: number) {
      if (count === last) return false;
      last = count;
      return true;
    },
  };
}
