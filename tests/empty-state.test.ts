import { describe, expect, it } from "vitest";
import { createEmptyStateTracker } from "../src/bench-kit/empty-state";

describe("createEmptyStateTracker", () => {
  it("applies the first observation even when it is zero", () => {
    const tracker = createEmptyStateTracker();
    expect(tracker.apply(0)).toBe(true);
    expect(tracker.tableCount).toBe(0);
  });

  it("skips repeated counts and applies changes in both directions", () => {
    const tracker = createEmptyStateTracker();
    tracker.apply(0);
    expect(tracker.apply(0)).toBe(false);

    expect(tracker.apply(2)).toBe(true);
    expect(tracker.tableCount).toBe(2);
    expect(tracker.apply(2)).toBe(false);

    expect(tracker.apply(0)).toBe(true);
    expect(tracker.tableCount).toBe(0);
  });
});
