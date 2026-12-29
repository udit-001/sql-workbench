import type { Engine, Outcome, QueryOutcome, RunOptions } from "./engine";

export type FakeHandler = (sql: string) => Outcome | Promise<Outcome>;

/**
 * Test double for the Engine seam. All app logic is driven through
 * FakeEngine in unit tests — no WASM is ever loaded (LEARN-200 testing
 * decisions). The handler maps each submitted SQL to a canned Outcome.
 */
export class FakeEngine implements Engine {
  readonly calls: string[] = [];
  readonly runCalls: string[] = [];
  readonly checkCalls: string[] = [];
  readonly runOptions: (RunOptions | undefined)[] = [];
  readonly checkOptions: (RunOptions | undefined)[] = [];

  constructor(
    private readonly handler: FakeHandler,
    private readonly checkHandler: FakeHandler = handler,
  ) {}

  run(sql: string, options?: RunOptions): Promise<Outcome> {
    this.calls.push(sql);
    this.runCalls.push(sql);
    this.runOptions.push(options);
    return Promise.resolve(this.handler(sql));
  }

  check(sql: string, options?: RunOptions): Promise<Outcome> {
    this.calls.push(sql);
    this.checkCalls.push(sql);
    this.checkOptions.push(options);
    return Promise.resolve(this.checkHandler(sql));
  }
}

export function okOutcome(parts: {
  columns: string[];
  rows: QueryOutcome["rows"];
  ms?: number;
  rowCount?: number;
  truncated?: boolean;
}): QueryOutcome {
  return {
    kind: "ok",
    columns: parts.columns,
    rows: parts.rows,
    rowCount: parts.rowCount ?? parts.rows.length,
    truncated: parts.truncated ?? false,
    ms: parts.ms ?? 0,
  };
}

export function errorOutcome(message: string): Outcome {
  return { kind: "error", message };
}
