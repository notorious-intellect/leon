// FEAT-42 — the three-way block merge, pinned.
//
// The property that matters is the one a whole-block last-write-wins merge
// loses: two people editing DIFFERENT cells of the same table must BOTH
// survive. Everything else here is the tie-breaking and the error path.

import { describe, expect, test } from "bun:test";
import {
  BlockConflictResolver,
  TableConflictResolutionContext,
  blockLabel,
  blockSignature,
  type ConflictSide,
} from "../apps/leon-web/src/conflictResolver.ts";
import type { Block, TableBlock, TextBlock } from "../packages/leon-core/src/index.ts";

const TABLE = ["| a | b |", "| --- | --- |", "| 1 | 2 |"].join("\n");
const table = (id: string, markdown: string): TableBlock => ({ id, type: "table", markdown });
const text = (id: string, markdown: string): TextBlock => ({ id, type: "text", markdown });

/** Swaps one cell of a table fixture, so a test reads as "X edited cell r,c". */
function cell(md: string, row: number, col: number, value: string): string {
  return setCell(md, row, col, value);
}
function setCell(md: string, row: number, col: number, value: string): string {
  // re-implemented through the core helper the context itself uses
  const lines = md.split("\n");
  const idx: number[] = [];
  lines.forEach((l, i) => {
    if (l.trim().includes("|")) idx.push(i);
  });
  const target = idx[row + (row >= 1 ? 1 : 0)]; // skip the separator row
  if (target === undefined) return md;
  const cs = lines[target]!.split("|").map((c) => c.trim()).slice(1, -1);
  while (cs.length <= col) cs.push("");
  cs[col] = value;
  lines[target] = "|" + cs.map((c) => ` ${c} `).join("|") + "|";
  return lines.join("\n");
}

const ids = (bs: Block[]): string[] => bs.map((b) => b.id);
const mdOf = (b: Block | undefined): string => {
  const o = b as { markdown?: unknown } | undefined;
  return typeof o?.markdown === "string" ? o.markdown : "";
};

describe("BlockConflictResolver", () => {
  test("blocks both sides agree on are kept and raise no conflict", () => {
    const a = [text("b1", "same")];
    const r = new BlockConflictResolver(a, a.map((b) => ({ ...b })), a.map((b) => ({ ...b })));
    const out = r.resolve();
    expect(out.conflicts).toHaveLength(0);
    expect(ids(out.blocks)).toEqual(["b1"]);
  });

  test("a block only the local side moved keeps the local version", () => {
    const base = [text("b1", "original")];
    const local = [text("b1", "mine")];
    const out = new BlockConflictResolver(base, local, base.map((b) => ({ ...b }))).resolve();
    expect(out.conflicts).toHaveLength(0);
    expect(mdOf(out.blocks[0])).toBe("mine");
  });

  test("a block only the remote side moved takes the remote version", () => {
    const base = [text("b1", "original")];
    const remote = [text("b1", "theirs")];
    const out = new BlockConflictResolver(base, base.map((b) => ({ ...b })), remote).resolve();
    expect(out.conflicts).toHaveLength(0);
    expect(mdOf(out.blocks[0])).toBe("theirs");
  });

  test("a block both sides moved is a conflict, and the local side wins by default", () => {
    const base = [text("b1", "original")];
    const local = [text("b1", "mine")];
    const remote = [text("b1", "theirs")];
    const out = new BlockConflictResolver(base, local, remote).resolve();
    expect(out.conflicts).toHaveLength(1);
    expect(out.conflicts[0]!.blockId).toBe("b1");
    expect(out.conflicts[0]!.local).toContain("mine");
    expect(out.conflicts[0]!.remote).toContain("theirs");
    expect(out.conflicts[0]!.table).toBe(false);
    expect(mdOf(out.blocks[0])).toBe("mine");
  });

  test("the remote policy takes the remote side of a both-moved block", () => {
    const base = [text("b1", "original")];
    const local = [text("b1", "mine")];
    const remote = [text("b1", "theirs")];
    const out = new BlockConflictResolver(base, local, remote).resolve("remote" satisfies ConflictSide);
    expect(mdOf(out.blocks[0])).toBe("theirs");
  });

  test("edits to DIFFERENT cells of one table both survive", () => {
    // the property whole-block last-write-wins loses
    const base = [table("t1", TABLE)];
    const local = [table("t1", cell(TABLE, 1, 0, "mine"))]; // data row, col 0
    const remote = [table("t1", cell(TABLE, 0, 1, "theirs"))]; // header row, col 1
    const out = new BlockConflictResolver(base, local, remote).resolve();
    expect(out.conflicts).toHaveLength(1);
    expect(out.conflicts[0]!.table).toBe(true);
    expect(out.conflicts[0]!.contested).toHaveLength(0); // nothing needed a tie-break
    const merged = mdOf(out.blocks[0]);
    expect(merged).toContain("mine");
    expect(merged).toContain("theirs");
  });

  test("the same cell moved by both sides is contested and the policy decides it", () => {
    const base = [table("t1", TABLE)];
    const local = [table("t1", cell(TABLE, 1, 0, "mine"))];
    const remote = [table("t1", cell(TABLE, 1, 0, "theirs"))];
    const out = new BlockConflictResolver(base, local, remote).resolve();
    expect(out.conflicts[0]!.contested).toHaveLength(1);
    expect(out.conflicts[0]!.contested[0]).toMatchObject({ row: 1, col: 0, local: "mine", remote: "theirs" });
    expect(mdOf(out.blocks[0])).toContain("mine");
    const remoteWin = new BlockConflictResolver(base, local, remote).resolve("remote");
    expect(mdOf(remoteWin.blocks[0])).toContain("theirs");
  });

  test("a recorded pick is a tie-break, not an eraser", () => {
    // The other side's INDEPENDENT cell must survive the decision — a pick
    // settles the cells the two sides disagree on and nothing else.
    const base = [table("t1", TABLE)];
    const local = [table("t1", cell(TABLE, 1, 0, "mine"))]; // data row, col 0
    const remote = [table("t1", cell(TABLE, 1, 1, "theirs"))]; // data row, col 1
    const out = new BlockConflictResolver(base, local, remote).resolve("local", { t1: "local" });
    expect(out.conflicts).toHaveLength(0); // decided — off the list
    const merged = mdOf(out.blocks[0]);
    expect(merged).toContain("mine");
    expect(merged).toContain("theirs");
    // The remote pick settles a genuinely contested cell and still keeps both.
    const local2 = [table("t1", cell(TABLE, 1, 0, "mine"))];
    const remote2 = [table("t1", cell(TABLE, 1, 0, "theirs"))];
    const out2 = new BlockConflictResolver(base, local2, remote2).resolve("local", { t1: "remote" });
    expect(mdOf(out2.blocks[0])).toContain("theirs");
    expect(mdOf(out2.blocks[0])).not.toContain("mine");
  });

  test("tables that disagree on column count are an error, not a guess", () => {
    const base = [table("t1", TABLE)];
    const local = [table("t1", cell(TABLE, 1, 0, "mine"))];
    const remote = [table("t1", "| a | b | c |\n| --- | --- | --- |\n| 1 | 2 | 3 |")];
    const out = new BlockConflictResolver(base, local, remote).resolve();
    expect(out.errors).toHaveLength(1);
    expect(out.errors[0]).toContain("column count");
    expect(out.conflicts[0]!.table).toBe(false); // fell back to the block merge
    expect(mdOf(out.blocks[0])).toContain("mine");
  });

  test("a block deleted locally and untouched remotely stays deleted", () => {
    const base = [text("b1", "x"), text("b2", "y")];
    const local = [text("b2", "y")];
    const out = new BlockConflictResolver(base, local, base.map((b) => ({ ...b }))).resolve();
    expect(ids(out.blocks)).toEqual(["b2"]);
    expect(out.conflicts).toHaveLength(0);
  });

  test("a block deleted locally but moved remotely is a conflict", () => {
    const base = [text("b1", "x")];
    const remote = [text("b1", "theirs")];
    // local-first: the deletion is the latest local intent, so it stands —
    // but the conflict is still reported so the surface can offer "take theirs".
    const localWin = new BlockConflictResolver(base, [], remote).resolve();
    expect(localWin.conflicts).toHaveLength(1);
    expect(localWin.conflicts[0]!.local).toBe("(deleted)");
    expect(ids(localWin.blocks)).toEqual([]);
    const remoteWin = new BlockConflictResolver(base, [], remote).resolve("remote");
    expect(ids(remoteWin.blocks)).toEqual(["b1"]);
    expect(mdOf(remoteWin.blocks[0])).toBe("theirs");
  });

  test("a block only the remote has is appended after the local list", () => {
    const base: Block[] = [];
    const local = [text("b1", "mine")];
    const remote = [text("b1", "mine"), text("b2", "new")];
    const out = new BlockConflictResolver(base, local, remote).resolve();
    expect(ids(out.blocks)).toEqual(["b1", "b2"]);
    expect(out.conflicts).toHaveLength(0);
  });

  test("a block gone from both sides drops out", () => {
    const base = [text("b1", "x"), text("b2", "y")];
    const out = new BlockConflictResolver(base, [text("b2", "y")], [text("b2", "y")]).resolve();
    expect(ids(out.blocks)).toEqual(["b2"]);
  });

  test("the merged list keeps the local order", () => {
    const base = [text("a", "1"), text("b", "2"), text("c", "3")];
    const local = [text("c", "3"), text("b", "2"), text("a", "1")];
    const out = new BlockConflictResolver(base, local, base.map((b) => ({ ...b }))).resolve();
    expect(ids(out.blocks)).toEqual(["c", "b", "a"]);
  });
});

describe("TableConflictResolutionContext", () => {
  test("an unaligned header returns null instead of guessing", () => {
    const ctx = new TableConflictResolutionContext(TABLE, TABLE, "| a | b |\n| --- | --- |\n| 1 | 2 |");
    expect(ctx.merge("local")).not.toBeNull();
    const bad = new TableConflictResolutionContext(TABLE, TABLE, "| a |\n| --- |\n| 1 |");
    expect(bad.merge("local")).toBeNull();
  });

  test("an empty base is fine; an empty local or remote side is not mergeable", () => {
    // base empty + both sides holding the same table = they agree, no null
    expect(new TableConflictResolutionContext("", TABLE, TABLE).merge("local")).not.toBeNull();
    // either working side empty = there is no grid to align against
    expect(new TableConflictResolutionContext(TABLE, "", TABLE).merge("local")).toBeNull();
    expect(new TableConflictResolutionContext(TABLE, TABLE, "").merge("local")).toBeNull();
  });

  test("contested cells are reported with both candidate values", () => {
    const ctx = new TableConflictResolutionContext(TABLE, cell(TABLE, 1, 1, "L"), cell(TABLE, 1, 1, "R"));
    const out = ctx.merge("local");
    expect(out).not.toBeNull();
    expect(out!.contested).toEqual([{ row: 1, col: 1, local: "L", remote: "R" }]);
    expect(out!.markdown).toContain("L");
    expect(ctx.merge("remote")!.markdown).toContain("R");
  });
});

describe("blockSignature / blockLabel", () => {
  test("the signature separates markdown, rawCode and title", () => {
    expect(blockSignature(text("b", "x"))).not.toBe(blockSignature(table("b", "x")));
    expect(blockSignature(text("b", "x"))).toBe(blockSignature(text("b", "x")));
    expect(blockSignature({ id: "b", type: "code", language: "ts", rawCode: "x" })).toContain("code");
  });

  test("the label truncates and names an empty block", () => {
    expect(blockLabel(text("b", ""))).toBe("(empty block)");
    expect(blockLabel(text("b", "  \n "))).toBe("(empty block)");
    const long = blockLabel(text("b", "y".repeat(200)));
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long.endsWith("…")).toBe(true);
  });

  test("whitespace inside a label is collapsed to one line", () => {
    expect(blockLabel(text("b", "a\n\n  b"))).toBe("a b");
  });
});