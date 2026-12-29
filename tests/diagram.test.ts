import { afterEach, describe, expect, it } from "vitest";
import { DiagramPane } from "../src/ui/diagram";
import { layoutTables, loadRelations, type Relation, type SchemaTable } from "../src/bench-kit/schema";
import { FakeEngine, errorOutcome, okOutcome } from "../src/bench-kit/fake-engine";
import type { Outcome } from "../src/bench-kit/engine";

describe("loadRelations", () => {
  it("parses PRAGMA foreign_key_list rows into relations", async () => {
    const engine = new FakeEngine((sql) => {
      if (sql.includes("sqlite_master")) {
        return okOutcome({ columns: ["name"], rows: [["orders"]], ms: 1 });
      }
      expect(sql).toContain('PRAGMA foreign_key_list("orders")');
      // row shape: [id, seq, table, from, to, on_update, on_delete, match]
      return okOutcome({
        columns: ["id", "seq", "table", "from", "to", "on_update", "on_delete", "match"],
        rows: [[0, 0, "customers", "customer_id", "id", "NO ACTION", "NO ACTION", "NONE"]],
        ms: 1,
      });
    });

    const relations = await loadRelations(engine);
    expect(relations).toEqual([
      { from: { table: "orders", column: "customer_id" }, to: { table: "customers", column: "id" } },
    ]);
  });

  it("maps an implicit reference (null target column) to an empty string", async () => {
    const engine = new FakeEngine(() =>
      okOutcome({
        columns: ["id", "seq", "table", "from", "to"],
        rows: [[0, 0, "customers", "customer_id", null]],
        ms: 1,
      }),
    );
    const relations = await loadRelations(engine);
    expect(relations[0]?.to.column).toBe("");
  });

  it("returns no relations when no table declares foreign keys", async () => {
    const engine = new FakeEngine(() => okOutcome({ columns: [], rows: [], ms: 1 }));
    expect(await loadRelations(engine)).toEqual([]);
  });
});

const t = (name: string): SchemaTable => ({ name, rowCount: 3, columns: [] });

describe("layoutTables", () => {
  const rel = (fromTable: string, toTable: string): Relation => ({
    from: { table: fromTable, column: "x" },
    to: { table: toTable, column: "y" },
  });

  it("places referenced tables left of referencing ones", () => {
    const tables = [t("orders"), t("order_items"), t("customers")];
    const relations = [rel("orders", "customers"), rel("order_items", "orders")];

    const laid = layoutTables(tables, relations);
    const layerOf = (name: string) => laid.find((n) => n.table.name === name)?.layer;
    expect(layerOf("customers")).toBe(0);
    expect(layerOf("orders")).toBe(1);
    expect(layerOf("order_items")).toBe(2);
  });

  it("keeps cycles and self-references from looping forever", () => {
    const laid = layoutTables([t("a"), t("b"), t("c")], [
      rel("a", "b"),
      rel("b", "a"),
      rel("c", "c"),
    ]);
    expect(laid.every((n) => Number.isInteger(n.layer))).toBe(true);
  });

  it("gives unrelated tables layer 0", () => {
    const laid = layoutTables([t("solo")], []);
    expect(laid).toEqual([{ table: t("solo"), layer: 0 }]);
  });
});

const CHAR_W = 8;

class FakeSvgElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeSvgElement[] = [];
  readonly style: Record<string, string> = {};
  readonly classList = {
    add: (...names: string[]) => {
      this.attributes.set("class", [...this.classNames(), ...names].join(" "));
    },
  };
  textContent = "";
  innerHTML = "";

  classNames(): string[] {
    return (this.attributes.get("class") ?? "").split(/\s+/).filter(Boolean);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  append(...children: FakeSvgElement[]): void {
    this.children.push(...children);
  }

  replaceChildren(...children: FakeSvgElement[]): void {
    this.children.splice(0, this.children.length, ...children);
  }

  addEventListener(): void {}

  getComputedTextLength(): number {
    return this.textContent.length * CHAR_W;
  }
}

function findAll(root: FakeSvgElement, className: string): FakeSvgElement[] {
  const found: FakeSvgElement[] = [];
  const visit = (el: FakeSvgElement) => {
    if (el.classNames().includes(className)) found.push(el);
    for (const child of el.children) visit(child);
  };
  visit(root);
  return found;
}

describe("DiagramPane", () => {
  const previousDocument = (globalThis as { document?: unknown }).document;

  afterEach(() => {
    if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = previousDocument;
  });

  it("keeps the FK chip left of the type on a long column name", () => {
    (globalThis as { document: unknown }).document = {
      createElementNS: () => new FakeSvgElement(),
      createElement: () => new FakeSvgElement(),
    };
    const container = new FakeSvgElement();
    const pane = new DiagramPane(container as unknown as HTMLElement, () => {});

    const orders: SchemaTable = {
      name: "orders",
      rowCount: 3,
      columns: [
        { name: "id", type: "INTEGER" },
        { name: "preferred_shipping_address_id", type: "INTEGER" },
      ],
    };
    const addresses: SchemaTable = {
      name: "addresses",
      rowCount: 3,
      columns: [{ name: "id", type: "INTEGER" }],
    };
    const relations: Relation[] = [
      {
        from: { table: "orders", column: "preferred_shipping_address_id" },
        to: { table: "addresses", column: "id" },
      },
    ];

    pane.render(layoutTables([addresses, orders], relations), relations);

    const root = container.children[0]!;
    const longName = findAll(root, "diagram-column").find((el) =>
      el.textContent.startsWith("preferred"),
    )!;
    const type = findAll(root, "diagram-type").find(
      (el) => el.getAttribute("y") === longName.getAttribute("y"),
    )!;
    const chip = findAll(root, "diagram-chip")[0]!;
    const chipX = Number(chip.getAttribute("x"));
    const chipRight = chipX + Number(chip.getAttribute("width"));
    const typeLeft = Number(type.getAttribute("x")) - type.getComputedTextLength();

    expect(longName.textContent.endsWith("…")).toBe(true);
    expect(chipX).toBeLessThan(typeLeft);
    expect(chipRight).toBeLessThanOrEqual(typeLeft);
  });
});
