import { describe, expect, it } from "vitest";
import { buildSwitchPrompt } from "../src/bench-kit/switch-prompt";

const clean = { dataChanged: false, sqlEdited: false, importedTables: [] };

describe("buildSwitchPrompt", () => {
  it("returns null when there is no pending work", () => {
    expect(buildSwitchPrompt("Bookshop", clean)).toBeNull();
    expect(buildSwitchPrompt("no sample data", clean)).toBeNull();
  });

  it("names the sample target and chooses a concise confirm label", () => {
    const prompt = buildSwitchPrompt("Bookshop", { ...clean, dataChanged: true });
    expect(prompt).toEqual({
      title: "Switch to Bookshop?",
      message: "Table and data changes will be lost.",
      confirmLabel: "Discard and switch",
    });
  });

  it("uses the empty target title for no sample data", () => {
    const prompt = buildSwitchPrompt("no sample data", { ...clean, sqlEdited: true });
    expect(prompt).toEqual({
      title: "Switch to no sample data?",
      message: "The SQL in the editor will be discarded.",
      confirmLabel: "Discard and switch",
    });
  });

  it("lists imported tables quoted and truncates after three", () => {
    expect(
      buildSwitchPrompt("Bookshop", { ...clean, importedTables: ["people"] })?.message,
    ).toBe('Imported table "people" will be discarded.');

    expect(
      buildSwitchPrompt("Bookshop", {
        ...clean,
        importedTables: ["people", "orders", "notes", "extra", "more"],
      })?.message,
    ).toBe('Imported tables "people", "orders", "notes" and 2 more will be discarded.');
  });

  it("combines every kind of pending work in one message", () => {
    const prompt = buildSwitchPrompt("Chinook", {
      dataChanged: true,
      sqlEdited: true,
      importedTables: ["one", "two"],
    });
    expect(prompt?.message).toBe(
      'Imported tables "one", "two" will be discarded. Table and data changes will be lost. The SQL in the editor will be discarded.',
    );
  });
});
