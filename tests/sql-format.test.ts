import { describe, expect, it } from "vitest";
import { tidyErrorStatus, tidySql } from "../src/bench-kit/sql-format";

describe("tidySql", () => {
  it("breaks major clauses onto their own lines and uppercases keywords", () => {
    const result = tidySql(
      "select name, count(id) as n from customers where country = 'US' group by name order by n desc",
    );

    expect(result.changed).toBe(true);
    expect(result.sql).toBe(
      [
        "SELECT",
        "  name,",
        "  count(id) AS n",
        "FROM",
        "  customers",
        "WHERE",
        "  country = 'US'",
        "GROUP BY",
        "  name",
        "ORDER BY",
        "  n DESC",
      ].join("\n"),
    );
  });

  it("keeps strings, quoted identifiers, and comments intact", () => {
    const sql = "select '-- not a comment', \"Quoted Name\" from t -- tail comment\nwhere a = 'x'";

    expect(tidySql(sql).sql).toBe(
      "SELECT\n  '-- not a comment',\n  \"Quoted Name\"\nFROM\n  t -- tail comment\nWHERE\n  a = 'x'",
    );
  });

  it("separates multiple statements with a blank line", () => {
    expect(tidySql("select * from a; select * from b;").sql).toBe(
      "SELECT\n  *\nFROM\n  a;\n\nSELECT\n  *\nFROM\n  b;",
    );
  });

  it("is idempotent and reports already tidy input as unchanged", () => {
    const once = tidySql("select * from customers");
    expect(once.changed).toBe(true);

    const twice = tidySql(once.sql);
    expect(twice).toEqual({ sql: once.sql, changed: false });
  });

  it("throws on unclosed quotes and maps the parse location to a status line", () => {
    let caught: unknown;
    try {
      tidySql("select * from t where a = 'x");
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(tidyErrorStatus(caught)).toBe(
      "Couldn't tidy SQL — check the SQL near line 1, column 27, then try again.",
    );
  });

  it("falls back to a generic status when the error has no location", () => {
    expect(tidyErrorStatus(new Error("boom"))).toBe(
      "Couldn't tidy SQL — check the SQL and try again.",
    );
  });
});
