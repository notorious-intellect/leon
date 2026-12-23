// FEAT-42 — block conflict resolution.
//
// Leon is local-first: the vault is the truth while you type, and the idea
// space is a REST snapshot you reconcile against. A three-way merge needs an
// ANCESTOR, and leon's ancestor is the copy of a document as it stood the
// last time the app saw it — captured per document on first open and kept in
// localStorage, so a snapshot regenerated afterwards can be told apart from
// the edits made in between.
//
// Two surfaces, because a table is not a string:
//   BlockConflictResolver          — merges by block id, whole block at a time
//   TableConflictResolutionContext — merges a table CELL by CELL, so two
//                                    people editing different cells of the
//                                    same table both survive the merge.

import { setTableCell, tableGrid, type Block } from "@leon/core";

/** Which side of a conflict a resolution took. */
export type ConflictSide = "local" | "remote";

/** One cell both sides changed — the ones a whole-table merge would lose. */
export interface ContestedCell {
  row: number;
  col: number;
  local: string;
  remote: string;
}

/** A block both sides edited since the ancestor. */
export interface BlockConflict {
  blockId: string;
  /** a short label for the surface: the block's own text, truncated */
  label: string;
  /** the two candidate versions, for the surface to show side by side */
  local: string;
  remote: string;
  /** true when the merge ran cell by cell rather than block by block */
  table: boolean;
  /** cells both sides changed; empty for a non-table block */
  contested: ContestedCell[];
}

export interface MergeResult {
  /** the merged block list — the resolution, ready to install */
  blocks: Block[];
  conflicts: BlockConflict[];
  /** blocks the cell merge could not align; the surface's error state */
  errors: string[];
}

/** Content signature: enough to tell two versions of a block apart without
 *  comparing every style flag. Style drift is a separate axis, and it is not
 *  what a conflict is about. */
export function blockSignature(b: Block): string {
  const o = b as { markdown?: unknown; rawCode?: unknown; title?: unknown };
  if (typeof o.markdown === "string") return b.type + "\u0000" + o.markdown;
  if (typeof o.rawCode === "string") return b.type + "\u0000" + o.rawCode;
  if (typeof o.title === "string") return b.type + "\u0000" + o.title;
  return b.type + "\u0000" + JSON.stringify(b);
}

/** A one-line label for the conflict surface. */
export function blockLabel(b: Block): string {
  const o = b as { markdown?: unknown; rawCode?: unknown; title?: unknown };
  const s =
    typeof o.markdown === "string"
      ? o.markdown
      : typeof o.rawCode === "string"
        ? o.rawCode
        : typeof o.title === "string"
          ? o.title
          : "";
  const t = s.replace(/\s+/g, " ").trim();
  if (t === "") return "(empty block)";
  return t.length > 60 ? t.slice(0, 57) + "…" : t;
}

/**
 * Merges one table three ways, CELL by CELL.
 *
 * A cell only ONE side changed takes that side. A cell BOTH sides changed is
 * reported as contested and the caller's policy decides it. A row the local
 * table does not have is left alone — a row added remotely cannot be written
 * into a shorter table without inventing one.
 *
 * `merge` returns null when the two sides' header rows disagree on width:
 * the grids cannot be aligned column by column, and guessing would be worse
 * than saying so. That is the resolver's error state.
 */
export class TableConflictResolutionContext {
  readonly base: string;
  readonly local: string;
  readonly remote: string;

  constructor(base: string, local: string, remote: string) {
    this.base = base;
    this.local = local;
    this.remote = remote;
  }

  merge(policy: ConflictSide): { markdown: string; contested: ContestedCell[] } | null {
    const gb = tableGrid(this.base);
    const gl = tableGrid(this.local);
    const gr = tableGrid(this.remote);
    if (gl.length === 0 || gr.length === 0) return null;
    const lw = gl[0]?.length ?? 0;
    const rw = gr[0]?.length ?? 0;
    if (lw !== rw) return null;

    const rows = Math.max(gl.length, gr.length);
    const cols = Math.max(lw, rw);
    let markdown = this.local;
    const contested: ContestedCell[] = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const bv = gb[row]?.[col] ?? "";
        const lv = gl[row]?.[col] ?? "";
        const rv = gr[row]?.[col] ?? "";
        if (lv === rv) continue; // both sides agree — nothing to decide
        const onlyLocalMoved = lv !== bv && rv === bv;
        const onlyRemoteMoved = lv === bv && rv !== bv;
        if (!onlyLocalMoved && !onlyRemoteMoved) contested.push({ row, col, local: lv, remote: rv });
        const takeRemote = onlyRemoteMoved || (!onlyLocalMoved && policy === "remote");
        if (takeRemote && row < gl.length) markdown = setTableCell(markdown, row, col, rv);
      }
    }
    return { markdown, contested };
  }
}

/**
 * Three-way merge of a document's blocks against its ancestor.
 *
 * Order of walk: the local list first (that is what the reader is looking
 * at), then any block only the remote has. A block present in the ancestor
 * and gone from BOTH sides is a deletion both sides agree on, and it drops.
 */
export class BlockConflictResolver {
  private readonly base: Map<string, Block>;
  private readonly local: Map<string, Block>;
  private readonly remote: Map<string, Block>;

  constructor(base: Block[], local: Block[], remote: Block[]) {
    this.base = new Map(base.map((b) => [b.id, b]));
    this.local = new Map(local.map((b) => [b.id, b]));
    this.remote = new Map(remote.map((b) => [b.id, b]));
  }

  /** `policy` breaks a tie only when both sides moved the same block; the
   *  default is the local side, which is leon's documented last-write-wins. */
  resolve(policy: ConflictSide = "local", picks: Record<string, ConflictSide> = {}): MergeResult {
    const conflicts: BlockConflict[] = [];
    const errors: string[] = [];
    const blocks: Block[] = [];
    const ids: string[] = [];
    for (const b of this.local.values()) ids.push(b.id);
    for (const b of this.remote.values()) if (!this.local.has(b.id)) ids.push(b.id);

    for (const id of ids) {
      const b = this.base.get(id);
      const l = this.local.get(id);
      const r = this.remote.get(id);
      const ls = l === undefined ? null : blockSignature(l);
      const rs = r === undefined ? null : blockSignature(r);
      const bs = b === undefined ? null : blockSignature(b);

      // A block the surface has already decided is not a conflict any more:
      // the chosen side is applied and the block drops off the list. This is
      // checked FIRST so a later resync cannot silently undo the decision —
      // once the ancestor records the resolved state, every other branch
      // below would read "only the remote moved" and take the space's copy.
      const decided = picks[id];
      if (decided !== undefined) {
        // A pick is a TIE-BREAK, not an eraser. On a table it re-runs the
        // cell-by-cell merge with the chosen side winning the contested
        // cells, so a cell only the other side moved still survives the
        // decision. The column-count error is swallowed here: the surface
        // already offered a choice and the user made one.
        const t = l !== undefined && r !== undefined && l.type === "table" && r.type === "table"
          ? this.mergeTable(b, l, r, id, decided, []) : null;
        const src = t !== null ? t.block : decided === "remote" ? r : l;
        if (src !== undefined) blocks.push(src);
        continue;
      }

      if (ls === null && rs === null) continue; // gone from both sides
      if (ls === rs) {
        if (l !== undefined) blocks.push(l);
        continue; // both sides agree
      }
      if (ls === bs) {
        if (r !== undefined) blocks.push(r);
        continue; // only the remote moved
      }
      if (rs === bs) {
        if (l !== undefined) blocks.push(l);
        continue; // only the local moved
      }

      // Both sides moved. A table merges cell by cell; anything else takes
      // the policy side and is reported so the surface can offer a choice.
      const merged = l !== undefined && r !== undefined ? this.mergeTable(b, l, r, id, policy, errors) : null;
      const winner = merged !== null ? merged.block : policy === "remote" && r !== undefined ? r : l;
      if (winner !== undefined) blocks.push(winner); // one side always exists here

      conflicts.push({
        blockId: id,
        label: blockLabel(l ?? r ?? b as Block),
        local: ls ?? "(deleted)",
        remote: rs ?? "(deleted)",
        table: merged !== null,
        contested: merged?.contested ?? [],
      });
    }
    return { blocks, conflicts, errors };
  }

  private mergeTable(
    b: Block | undefined,
    l: Block,
    r: Block,
    id: string,
    policy: ConflictSide,
    errors: string[],
  ): { block: Block; contested: ContestedCell[] } | null {
    if (l.type !== "table" || r.type !== "table") return null;
    const ctx = new TableConflictResolutionContext(b?.type === "table" ? b.markdown : "", l.markdown, r.markdown);
    const out = ctx.merge(policy);
    if (out === null) {
      errors.push(id + " — the two tables disagree on column count");
      return null;
    }
    return { block: { ...l, markdown: out.markdown }, contested: out.contested };
  }
}