import { describe, expect, it } from "vitest";
import {
  recoveryDoneMessage,
  recoveryProgressMessage,
  recoveryReason,
  STOPPED_QUERY_MESSAGE,
  STOPPED_QUERY_REASON,
} from "../src/bench-kit/recovery";

describe("recoveryReason", () => {
  it("classifies the engine stop abort as stop", () => {
    expect(recoveryReason(new Error(STOPPED_QUERY_REASON))).toBe("stop");
  });

  it("classifies any other failure as a crash", () => {
    expect(recoveryReason(new Error("worker crashed or failed to load"))).toBe("crash");
    expect(recoveryReason(new Error("no reply from the worker — the worker is stuck"))).toBe("crash");
    expect(recoveryReason("the query was stopped")).toBe("crash");
  });
});

describe("recovery copy", () => {
  it("shows Stop copy with no crash wording", () => {
    expect(recoveryProgressMessage("stop")).toBe("Query stopped - data reset to the original");
    expect(recoveryDoneMessage("stop")).toBe("Query stopped - data reset to the original");
    expect(recoveryProgressMessage("stop")).not.toContain("crashed");
    expect(recoveryDoneMessage("stop")).not.toContain("crashed");
  });

  it("keeps the existing crash copy for real crashes", () => {
    expect(recoveryProgressMessage("crash")).toBe("The database engine crashed — restarting…");
    expect(recoveryDoneMessage("crash")).toBe(
      "The database engine restarted — run your query again",
    );
  });

  it("names the stopped query result 'Query stopped'", () => {
    expect(STOPPED_QUERY_MESSAGE).toBe("Query stopped");
  });
});
