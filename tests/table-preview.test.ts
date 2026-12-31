import { describe, expect, it } from "vitest";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import { loadTablePreview } from "../src/bench-kit/table-preview";

describe("table preview", () => {
  it("selects every column from the quoted table capped at 100 rows", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["id"], rows: [] }));

    await loadTablePreview(engine, "orders");

    expect(engine.runCalls).toEqual(['SELECT * FROM "orders" LIMIT 100']);
  });

  it("escapes embedded double quotes in the table name", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: ["id"], rows: [] }));

    await loadTablePreview(engine, 'weird"name');

    expect(engine.runCalls).toEqual(['SELECT * FROM "weird""name" LIMIT 100']);
  });

  it("returns the engine rows through the public seam", async () => {
    const engine = new FakeEngine(() =>
      okOutcome({ columns: ["id", "name"], rows: [[1, "Ada"], [2, null]] }),
    );

    const outcome = await loadTablePreview(engine, "people");

    expect(engine.runCalls).toEqual(['SELECT * FROM "people" LIMIT 100']);
    expect(outcome).toEqual(
      okOutcome({ columns: ["id", "name"], rows: [[1, "Ada"], [2, null]] }),
    );
  });

  it("passes an engine error through verbatim", async () => {
    const engine = new FakeEngine(() => errorOutcome("no such table: gone"));

    const outcome = await loadTablePreview(engine, "gone");

    expect(outcome).toEqual({ kind: "error", message: "no such table: gone" });
  });
});
