import { describe, expect, it } from "vitest";
import { currentViewState, selectView, viewAfterCompletion } from "../src/bench-kit/view-state";

const desktop = { desktop: true, card: false };
const mobile = { desktop: false, card: false };
const card = { desktop: false, card: true };

describe("view state", () => {
  it("keeps results visible for query at desktop width", () => {
    expect(selectView("query", desktop).results).toBe(true);
  });

  it("keeps results visible for schema at desktop width", () => {
    expect(selectView("schema", desktop).results).toBe(true);
  });

  it("hides results for diagram and history at desktop width", () => {
    expect(selectView("diagram", desktop).results).toBe(false);
    expect(selectView("history", desktop).results).toBe(false);
  });

  it("shows results on mobile only for the results view", () => {
    expect(selectView("results", mobile).results).toBe(true);
    expect(selectView("query", mobile).results).toBe(false);
    expect(selectView("schema", mobile).results).toBe(false);
  });

  it("keeps results visible in card mode regardless of width", () => {
    expect(selectView("query", card).results).toBe(true);
    expect(selectView("schema", card).results).toBe(true);
    expect(selectView("results", card).results).toBe(true);
  });

  it("switches to card after mount", () => {
    const host: { dataset: { view?: string; mode?: string } } = {
      dataset: { view: "query" },
    };
    expect(currentViewState(host, false).results).toBe(false);

    host.dataset.mode = "card";
    expect(currentViewState(host, false).results).toBe(true);
  });
});

describe("viewAfterCompletion", () => {
  it("switches mobile query and schema views to results after a run", () => {
    expect(viewAfterCompletion({ dataset: { view: "query" } }, false)).toBe("results");
    expect(viewAfterCompletion({ dataset: { view: "schema" } }, false)).toBe("results");
    expect(viewAfterCompletion({ dataset: { view: "results" } }, false)).toBeNull();
    expect(viewAfterCompletion({ dataset: { view: "query", mode: "card" } }, false)).toBeNull();
  });

  it("does not switch desktop views after a run", () => {
    expect(viewAfterCompletion({ dataset: { view: "query" } }, true)).toBeNull();
    expect(viewAfterCompletion({ dataset: { view: "diagram" } }, true)).toBeNull();
  });
});
