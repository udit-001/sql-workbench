import { describe, expect, it } from "vitest";
import { resetDatasetEditor, resolveBootPrefill, starterQuery } from "../src/bench-kit/prefill";

const problem = { test: { rows: [] } } as const;

describe("resolveBootPrefill", () => {
  it("keeps an explicit sql attribute when a dataset is also loaded", () => {
    const sql = "SELECT name\nFROM card_demo;";
    expect(resolveBootPrefill(sql, "orders")).toBe(sql);
    expect(resolveBootPrefill(sql, undefined)).toBe(sql);
  });

  it("derives the starter query from the loaded dataset when sql is absent", () => {
    expect(resolveBootPrefill(undefined, "orders")).toBe(starterQuery("orders"));
    expect(resolveBootPrefill("", "orders")).toBe(starterQuery("orders"));
  });

  it("returns an empty prefill when neither sql nor a table exists", () => {
    expect(resolveBootPrefill(undefined, undefined)).toBe("");
  });
});

describe("resetDatasetEditor", () => {
  it("keeps the new dataset starter after a problem, as setProblem then setDataset(bookshop)", () => {
    const editor = { value: starterQuery("old_table") };
    let current: typeof problem | null = problem;

    resetDatasetEditor(
      editor,
      () => {
        current = null;
        editor.value = "";
      },
      "authors",
    );

    expect(current).toBeNull();
    expect(editor.value).toBe("SELECT *\nFROM authors\nLIMIT 10;");
  });
});
