// formula.test.ts — FEAT-47 table formula engine: the cell pool, the
// evaluator (refs, ranges, aggregates, every error marker), and the cell
// rewriter that keeps the pipe-table wire format verbatim.

import { describe, expect, test } from "bun:test";
import {
  evalCell, evalFormula, formatNumber, parseMarkdown,
  setTableCell, tableGrid, type TableBlock,
} from "../src/index.ts";

// A2=1 B2=2 A3=3 B3=x A4=4 B4=5 — the fixture's demo table, widened.
const grid = [
  ["a", "b", "total"],
  ["1", "2", ""],
  ["3", "x", ""],
  ["4", "5", ""],
];
const ev = (s: string) => evalFormula(s, grid);

describe("tableGrid", () => {
  test("strips separator rows and trims cells", () => {
    expect(tableGrid("| a | b |\n| --- | --- |\n| 1 | 2 |"))
      .toEqual([["a", "b"], ["1", "2"]]);
  });
  test("an all-empty row is real content", () => {
    expect(tableGrid("| a |\n| --- |\n|  |")).toEqual([["a"], [""]]);
  });
  test("no pipe lines -> empty grid", () => {
    expect(tableGrid("just text")).toEqual([]);
  });
});

describe("evalFormula", () => {
  test("arithmetic with precedence, parens and unary minus", () => {
    expect(ev("=1+2*3")).toEqual({ ok: true, value: 7 });
    expect(ev("=(1+2)*3")).toEqual({ ok: true, value: 9 });
    expect(ev("=-2+5")).toEqual({ ok: true, value: 3 });
    expect(ev("= 10 - 4 ")).toEqual({ ok: true, value: 6 });
  });
  test("cell refs are 1-based against the grid; text is #VALUE", () => {
    expect(ev("=B2")).toEqual({ ok: true, value: 2 });
    expect(ev("=A1")).toEqual({ ok: false, error: "#VALUE" });
  });
  test("ranges feed aggregates and skip text cells", () => {
    expect(ev("=SUM(A2:B3)")).toEqual({ ok: true, value: 6 });
    expect(ev("=SUM(A2:B4)")).toEqual({ ok: true, value: 15 });
  });
  test("AVG/MIN/MAX/COUNT/PRODUCT", () => {
    expect(ev("=AVG(A2:B2)")).toEqual({ ok: true, value: 1.5 });
    expect(ev("=MIN(A2:B4)")).toEqual({ ok: true, value: 1 });
    expect(ev("=MAX(A2:B4)")).toEqual({ ok: true, value: 5 });
    expect(ev("=COUNT(A2:B4)")).toEqual({ ok: true, value: 5 });
    expect(ev("=PRODUCT(A2:B2)")).toEqual({ ok: true, value: 2 });
  });
  test("error markers: #REF #NAME #DIV/0 #ERROR", () => {
    expect(ev("=A9")).toEqual({ ok: false, error: "#REF" });
    expect(ev("=SUM(A2:B9)")).toEqual({ ok: false, error: "#REF" });
    expect(ev("=FOO(A2)")).toEqual({ ok: false, error: "#NAME" });
    expect(ev("=1/0")).toEqual({ ok: false, error: "#DIV/0" });
    expect(ev("=(")).toEqual({ ok: false, error: "#ERROR" });
    expect(ev("=")).toEqual({ ok: false, error: "#ERROR" });
    expect(ev("=1+")).toEqual({ ok: false, error: "#ERROR" });
    expect(ev("=1 1")).toEqual({ ok: false, error: "#ERROR" });
  });
});

describe("evalCell", () => {
  test("literal text passes through untouched", () => {
    expect(evalCell("hello", grid)).toEqual({ kind: "value", text: "hello" });
  });
  test("formula cells evaluate live", () => {
    expect(evalCell("=A2+B2", grid)).toEqual({ kind: "formula", text: "3" });
  });
  test("error cells carry the marker as their text", () => {
    expect(evalCell("=A9", grid)).toEqual({ kind: "error", text: "#REF" });
  });
});

describe("formatNumber", () => {
  test("integers verbatim; floats round to 6 places, trailing zeros stripped", () => {
    expect(formatNumber(3)).toBe("3");
    expect(formatNumber(0.5)).toBe("0.5");
    expect(formatNumber(1 / 3)).toBe("0.333333");
    expect(formatNumber(-2.5)).toBe("-2.5");
    expect(formatNumber(2 / 4)).toBe("0.5");
  });
});

describe("setTableCell", () => {
  const md = "| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |";
  test("replaces a cell and round-trips through tableGrid", () => {
    const out = setTableCell(md, 1, 0, "9");
    expect(tableGrid(out)).toEqual([["a", "b"], ["9", "2"], ["3", "4"]]);
  });
  test("edits the header row (row 0)", () => {
    expect(tableGrid(setTableCell(md, 0, 1, "z")))
      .toEqual([["a", "z"], ["1", "2"], ["3", "4"]]);
  });
  test("pads a short row", () => {
    expect(tableGrid(setTableCell(md, 1, 2, "new")))
      .toEqual([["a", "b"], ["1", "2", "new"], ["3", "4"]]);
  });
  test("row outside the grid is a no-op", () => {
    expect(setTableCell(md, 9, 0, "x")).toBe(md);
  });
  test("separator rows and line order survive verbatim", () => {
    expect(setTableCell(md, 1, 0, "9").split("\n"))
      .toEqual(["| a | b |", "| --- | --- |", "| 9 | 2 |", "| 3 | 4 |"]);
  });
});

describe("wire round-trip", () => {
  test("formula cells survive markdown parse verbatim", () => {
    const blocks = parseMarkdown("| a | b |\n| --- | --- |\n| =1+1 | x |");
    const t = blocks.find((b): b is TableBlock => b.type === "table");
    expect(t?.markdown).toBe("| a | b |\n| --- | --- |\n| =1+1 | x |");
    expect(evalCell("=1+1", tableGrid(t!.markdown)).text).toBe("2");
  });
});