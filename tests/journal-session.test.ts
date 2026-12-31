import { describe, expect, it, vi } from "vitest";
import type { Outcome } from "../src/bench-kit/engine";
import { MemoryJournal, type WorkbenchEvent } from "../src/bench-kit/journal";
import { createJournalSession, type JournalHistoryView } from "../src/bench-kit/journal-session";
import type { Problem } from "../src/bench-kit/problem";

const okOutcome: Outcome = {
  kind: "ok",
  statements: [
    {
      kind: "ok",
      sql: "",
      columns: ["n"],
      rows: [[1]],
      rowCount: 1,
      truncated: false,
      ms: 2,
    },
  ],
  ms: 2,
};

const problem: Problem = {
  title: "Ratings per title",
  concept: "aggregate-null",
  test: { rows: [[1]] },
};

function resetEvent(id: string, ts: number): WorkbenchEvent {
  return { id, type: "dataset-reset", ts, fixture: "demo" };
}

function setup(journal: MemoryJournal | Promise<MemoryJournal> = new MemoryJournal()) {
  const shown: WorkbenchEvent[][] = [];
  const view: JournalHistoryView = {
    refresh: vi.fn(async (events) => {
      shown.push(events);
    }),
    refreshLabels: vi.fn(),
  };
  const onEvent = vi.fn();
  const session = createJournalSession({
    journal,
    view,
    datasetId: () => "demo",
    onEvent,
  });
  return { session, view, onEvent, shown };
}

describe("JournalSession", () => {
  it("records an event, refreshes the history view with newest-first events, and notifies the host", async () => {
    const journal = new MemoryJournal();
    const ctx = setup(Promise.resolve(journal));
    const first = resetEvent("a", 1);
    const second = resetEvent("b", 2);

    await ctx.session.recordEvent(first);
    await ctx.session.recordEvent(second);

    expect(await journal.list()).toEqual([second, first]);
    expect(ctx.shown.at(-1)).toEqual([second, first]);
    expect(ctx.onEvent).toHaveBeenNthCalledWith(1, first);
    expect(ctx.onEvent).toHaveBeenNthCalledWith(2, second);
  });

  it("does not refresh the view when the journal rejects the append", async () => {
    const failing = {
      append: vi.fn(async () => {
        throw new Error("storage full");
      }),
      list: vi.fn(async () => []),
    };
    const ctx = setup(failing as unknown as MemoryJournal);
    const event = resetEvent("a", 1);

    await expect(ctx.session.recordEvent(event)).rejects.toThrow("storage full");
    expect(ctx.view.refresh).not.toHaveBeenCalled();
    expect(ctx.onEvent).not.toHaveBeenCalled();
  });

  it("writes Run and Check attempts through the same journal and refreshes after each event", async () => {
    const journal = new MemoryJournal();
    const ctx = setup(journal);

    await ctx.session.attempts.run("SELECT 1;", okOutcome, "agent");
    let listed = await journal.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      type: "query",
      fixture: "demo",
      sql: "SELECT 1;",
      mode: "run",
      actor: "agent",
      ok: true,
      rows: 1,
      ms: 2,
    });

    await ctx.session.attempts.check(
      "SELECT 2;",
      okOutcome,
      problem,
      { outcome: "pass" },
      "learner",
    );
    listed = await journal.list();
    expect(listed).toHaveLength(3);
    const [step, query] = listed;
    expect(query).toMatchObject({ type: "query", fixture: "demo", sql: "SELECT 2;", mode: "check" });
    expect(step).toMatchObject({
      type: "step",
      fixture: "demo",
      queryId: query?.id,
      title: problem.title,
      concept: problem.concept,
      outcome: "pass",
      actor: "learner",
    });
    expect(ctx.view.refresh).toHaveBeenCalledTimes(3);
  });

  it("a repeated identical Run leaves the journal and history view untouched", async () => {
    const journal = new MemoryJournal();
    const ctx = setup(journal);

    await ctx.session.attempts.run("SELECT 1;", okOutcome, "learner");
    await ctx.session.attempts.run("SELECT 1;", okOutcome, "learner");

    expect(await journal.list()).toHaveLength(1);
    expect(ctx.view.refresh).toHaveBeenCalledTimes(1);
    expect(ctx.onEvent).toHaveBeenCalledTimes(1);
  });

  it("refreshes history on demand, recomputes labels, and lists events newest-first", async () => {
    const journal = new MemoryJournal();
    const ctx = setup(journal);
    await journal.append(resetEvent("a", 1));
    await journal.append(resetEvent("b", 2));

    await ctx.session.refresh();
    expect(ctx.shown.at(-1)?.map((event) => event.id)).toEqual(["b", "a"]);

    ctx.session.refreshLabels();
    expect(ctx.view.refreshLabels).toHaveBeenCalledOnce();

    expect((await ctx.session.events()).map((event) => event.id)).toEqual(["b", "a"]);
  });

  it("exports the journal as Markdown", async () => {
    const journal = new MemoryJournal();
    const ctx = setup(journal);
    await ctx.session.attempts.run("SELECT 1;", okOutcome);

    const markdown = await ctx.session.exportMarkdown();
    expect(markdown).toContain("# SQL practice");
    expect(markdown).toContain("SELECT 1;");
    expect(markdown).toContain("1 row · 2 ms");
  });
});
