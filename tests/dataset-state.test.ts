import { describe, expect, it } from "vitest";
import { DatasetState } from "../src/bench-kit/dataset-state";

const chinook = {
  id: "chinook",
  title: "Chinook",
  seedStatements: ["CREATE TABLE Customer (CustomerId INTEGER); INSERT INTO Customer VALUES (1);"],
};

const broken = {
  id: "broken",
  title: "Broken",
  seedStatements: ["SELECT * FROM missing;"],
};

class FakeLoader {
  seeded: string[] = [];
  failNext = false;

  async load(statements: string[]): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("bad seed");
    }
    this.seeded = [...statements];
  }
}

describe("DatasetState", () => {
  it("keeps the previous dataset after a failed switch, so reset restores it", async () => {
    const loader = new FakeLoader();
    const state = new DatasetState();

    await state.load(loader, chinook);
    loader.failNext = true;
    await expect(state.load(loader, broken)).rejects.toThrow("bad seed");

    expect(state.current).toEqual(chinook);
    loader.seeded = [];
    await state.reset(loader);
    expect(state.current).toEqual(chinook);
    expect(loader.seeded).toEqual(chinook.seedStatements);
  });
});
