import { describe, expect, it } from "vitest";
import { DEMO_DATASET } from "../src/demo-dataset";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe("DEMO_DATASET", () => {
  it("carries a slug id for journaling", () => {
    expect(DEMO_DATASET.id).toMatch(SLUG);
    expect(DEMO_DATASET.id).toBe("demo");
  });
});
