import { describe, expect, it } from "vitest";
import { createEmptyStateView } from "../src/ui/empty-state-view";

function setup() {
  const host = { dataset: {} as Record<string, string | undefined> } as unknown as HTMLElement;
  const emptyState = { hidden: true } as unknown as HTMLElement;
  const view = createEmptyStateView(host, emptyState);
  return { host, emptyState, view };
}

describe("empty state view", () => {
  it("shows only for an empty database with no query outcome", () => {
    const ctx = setup();
    expect(ctx.emptyState.hidden).toBe(true);
    expect(ctx.host.dataset.empty).toBeUndefined();

    ctx.view.setTableCount(0);
    expect(ctx.emptyState.hidden).toBe(false);
    expect(ctx.host.dataset.empty).toBe("true");

    ctx.view.setTableCount(2);
    expect(ctx.emptyState.hidden).toBe(true);
    expect(ctx.host.dataset.empty).toBeUndefined();
  });

  it("hides while an outcome is present and returns when it is cleared", () => {
    const ctx = setup();
    ctx.view.setTableCount(0);
    ctx.view.setResultsPresent(true);
    expect(ctx.emptyState.hidden).toBe(true);
    expect(ctx.host.dataset.empty).toBeUndefined();

    ctx.view.setResultsPresent(false);
    expect(ctx.emptyState.hidden).toBe(false);
    expect(ctx.host.dataset.empty).toBe("true");
  });

  it("keeps the empty state hidden when tables exist even without results", () => {
    const ctx = setup();
    ctx.view.setResultsPresent(false);
    ctx.view.setTableCount(1);
    expect(ctx.emptyState.hidden).toBe(true);
    expect(ctx.host.dataset.empty).toBeUndefined();
  });

  it("removes the layout marker on dispose", () => {
    const ctx = setup();
    ctx.view.setTableCount(0);
    ctx.view.dispose();
    expect(ctx.host.dataset.empty).toBeUndefined();
  });
});
