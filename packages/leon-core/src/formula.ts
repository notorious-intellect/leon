// formula.ts — FEAT-47 table formula engine.
//
// A pipe-table cell that starts with "=" is a formula: a tiny recursive
// descent parser evaluates it live against the table's own cell pool (the
// grid), spreadsheet-style. Coordinates are 1-based at the formula boundary
// — row 1 is the header row, so =A2+B2 in the first body row sums columns A
// and B of that row — while tableGrid/setTableCell speak 0-based content-row
// indices (row 0 = header). Functions (SUM/AVG/MIN/MAX/COUNT/PRODUCT) take
// cell refs and ranges (A1:B3); ranges contribute their numeric cells and
// skip text, COUNT counts numeric cells, empty aggregates follow spreadsheet
// semantics (SUM 0, PRODUCT 1, COUNT 0, AVG #DIV/0, MIN/MAX 0). Errors are
// markers, never thrown past the edge: #ERROR (bad syntax), #NAME (unknown
// function), #REF (reference outside the grid), #VALUE (operand is not a
// number), #DIV/0 (division by zero).
//
// The wire format is untouched: a table block stays `markdown`, formulas are
// just cell text, so serialization and the leon round-trip stay verbatim.

/** Cells of one pipe-table line (leading/trailing pipes trimmed, cells trimmed). */
export function cellsOf(line: string): string[] {
  return line.split("|").map((c) => c.trim()).slice(1, -1);
}

/** A separator row is every cell dashes/colons (| --- | :--: |). */
function isSepRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));
}

/**
 * The table's cell pool: content rows (separator rows removed, cells
 * trimmed). Row 0 is the header row. An all-empty row (|  |  |) is real
 * content — idea renders empty grids.
 */
export function tableGrid(markdown: string): string[][] {
  return markdown
    .split("\n")
    .filter((l) => l.trim().includes("|"))
    .map(cellsOf)
    .filter((cs) => !isSepRow(cs));
}

class FErr extends Error {
  constructor(public code: string, msg: string) { super(msg); }
}

type Tok =
  | { t: "num"; v: number }
  | { t: "ref"; s: string }
  | { t: "id"; s: string }
  | { t: "op"; s: string };

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === undefined) break;
    if (/\s/.test(c)) { i += 1; continue; }
    const num = /^[0-9]+(?:\.[0-9]+)?/.exec(src.slice(i));
    if (num) { const s = num[0]!; toks.push({ t: "num", v: parseFloat(s) }); i += s.length; continue; }
    const ref = /^[A-Za-z]+[0-9]+/.exec(src.slice(i));
    if (ref) { const s = ref[0]!; toks.push({ t: "ref", s: s.toUpperCase() }); i += s.length; continue; }
    const id = /^[A-Za-z]+/.exec(src.slice(i));
    if (id) { const s = id[0]!; toks.push({ t: "id", s: s.toUpperCase() }); i += s.length; continue; }
    if ("+-*/():,".includes(c)) { toks.push({ t: "op", s: c }); i += 1; continue; }
    throw new FErr("#ERROR", `unexpected "${c}"`);
  }
  return toks;
}

type Node =
  | { t: "num"; v: number }
  | { t: "ref"; col: number; row: number }
  | { t: "range"; a: [number, number]; b: [number, number] }
  | { t: "call"; fn: string; args: Node[] }
  | { t: "bin"; op: "+" | "-" | "*" | "/"; l: Node; r: Node }
  | { t: "neg"; x: Node };

function parseRef(s: string): { col: number; row: number } {
  const m = /^([A-Z]+)([0-9]+)$/.exec(s);
  if (!m) throw new FErr("#ERROR", `bad cell ref "${s}"`);
  let col = 0;
  for (const ch of m[1] ?? "") col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col: col - 1, row: parseInt(m[2] ?? "1", 10) };
}

class Parser {
  private pos = 0;
  constructor(private toks: Tok[]) {}
  /** Public: evalFormula checks for trailing input after parsing. */
  peek(): Tok | undefined { return this.toks[this.pos]; }
  private next(): Tok {
    const t = this.toks[this.pos];
    if (!t) throw new FErr("#ERROR", "unexpected end of formula");
    this.pos += 1;
    return t;
  }
  private eat(s: string): void {
    const t = this.next();
    if (t.t !== "op" || t.s !== s) throw new FErr("#ERROR", `expected "${s}"`);
  }

  expr(): Node {
    let l = this.term();
    for (;;) {
      const t = this.peek();
      if (t?.t === "op" && (t.s === "+" || t.s === "-")) {
        this.next();
        l = { t: "bin", op: t.s, l, r: this.term() };
      } else return l;
    }
  }
  private term(): Node {
    let l = this.factor();
    for (;;) {
      const t = this.peek();
      if (t?.t === "op" && (t.s === "*" || t.s === "/")) {
        this.next();
        l = { t: "bin", op: t.s, l, r: this.factor() };
      } else return l;
    }
  }
  private factor(): Node {
    const t = this.peek();
    if (t?.t === "op" && t.s === "-") { this.next(); return { t: "neg", x: this.factor() }; }
    return this.primary();
  }
  private primary(): Node {
    const t = this.next();
    if (t.t === "num") return { t: "num", v: t.v };
    if (t.t === "ref") {
      const ref = parseRef(t.s);
      const n = this.peek();
      if (n?.t === "op" && n.s === ":") {
        this.next();
        const n2 = this.next();
        if (n2.t !== "ref") throw new FErr("#ERROR", "range end must be a cell ref");
        const r2 = parseRef(n2.s);
        return { t: "range", a: [ref.col, ref.row], b: [r2.col, r2.row] };
      }
      return { t: "ref", col: ref.col, row: ref.row };
    }
    if (t.t === "id") {
      this.eat("(");
      const args: Node[] = [];
      const close = this.peek();
      if (!(close?.t === "op" && close.s === ")")) {
        for (;;) {
          args.push(this.expr());
          const n = this.peek();
          if (n?.t === "op" && n.s === ",") { this.next(); continue; }
          break;
        }
      }
      this.eat(")");
      return { t: "call", fn: t.s, args };
    }
    if (t.t === "op" && t.s === "(") { const e = this.expr(); this.eat(")"); return e; }
    throw new FErr("#ERROR", "unexpected token");
  }
}

const FNS = new Set(["SUM", "AVG", "MIN", "MAX", "COUNT", "PRODUCT"]);

function cellNumber(col: number, row: number, grid: string[][]): number {
  const raw = grid[row - 1]?.[col];
  if (raw === undefined) throw new FErr("#REF", `cell ${col + 1},${row} is outside the grid`);
  const n = Number(raw);
  if (raw === "" || Number.isNaN(n)) throw new FErr("#VALUE", `"${raw}" is not a number`);
  return n;
}

function rangeNumbers(a: [number, number], b: [number, number], grid: string[][]): number[] {
  const cLo = Math.min(a[0], b[0]); const cHi = Math.max(a[0], b[0]);
  const rLo = Math.min(a[1], b[1]); const rHi = Math.max(a[1], b[1]);
  const out: number[] = [];
  for (let r = rLo; r <= rHi; r++) {
    for (let c = cLo; c <= cHi; c++) {
      const raw = grid[r - 1]?.[c];
      if (raw === undefined) throw new FErr("#REF", "range reaches outside the grid");
      const n = Number(raw);
      if (raw !== "" && !Number.isNaN(n)) out.push(n);
    }
  }
  return out;
}

function evalNode(n: Node, grid: string[][]): number {
  switch (n.t) {
    case "num": return n.v;
    case "ref": return cellNumber(n.col, n.row, grid);
    case "range": return rangeNumbers(n.a, n.b, grid).reduce((s, x) => s + x, 0);
    case "bin": {
      const l = evalNode(n.l, grid); const r = evalNode(n.r, grid);
      if (n.op === "+") return l + r;
      if (n.op === "-") return l - r;
      if (n.op === "*") return l * r;
      if (r === 0) throw new FErr("#DIV/0", "division by zero");
      return l / r;
    }
    case "neg": return -evalNode(n.x, grid);
    case "call": {
      if (!FNS.has(n.fn)) throw new FErr("#NAME", `unknown function ${n.fn}`);
      const nums: number[] = [];
      for (const a of n.args) {
        if (a.t === "range") nums.push(...rangeNumbers(a.a, a.b, grid));
        else if (a.t === "num") nums.push(a.v);
        else if (a.t === "ref") {
          try { nums.push(cellNumber(a.col, a.row, grid)); }
          catch (e) { if (!(e instanceof FErr && e.code === "#VALUE")) throw e; }
        } else throw new FErr("#VALUE", "argument is not a cell, range or number");
      }
      switch (n.fn) {
        case "SUM": return nums.reduce((s, x) => s + x, 0);
        case "PRODUCT": return nums.reduce((s, x) => s * x, 1);
        case "COUNT": return nums.length;
        case "AVG":
          if (nums.length === 0) throw new FErr("#DIV/0", "average of an empty range");
          return nums.reduce((s, x) => s + x, 0) / nums.length;
        case "MIN": return nums.length === 0 ? 0 : Math.min(...nums);
        case "MAX": return nums.length === 0 ? 0 : Math.max(...nums);
      }
      throw new FErr("#NAME", `unknown function ${n.fn}`);
    }
  }
}

/** Evaluate one formula (leading "=" included) against the cell pool. */
export function evalFormula(src: string, grid: string[][]):
  { ok: true; value: number } | { ok: false; error: string } {
  const body = src.replace(/^=\s*/, "");
  if (body === "") return { ok: false, error: "#ERROR" };
  try {
    const toks = tokenize(body);
    if (toks.length === 0) return { ok: false, error: "#ERROR" };
    const p = new Parser(toks);
    const node = p.expr();
    if (p.peek() !== undefined) throw new FErr("#ERROR", "trailing input");
    return { ok: true, value: evalNode(node, grid) };
  } catch (e) {
    if (e instanceof FErr) return { ok: false, error: e.code };
    throw e;
  }
}

/** Numbers render verbatim when integral; floats round to 6 places, trailing
 *  zeros stripped (String(Number(...))). */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "#VALUE";
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(6)));
}

export interface CellResult { kind: "value" | "formula" | "error"; text: string }

/** One table cell, rendered: literals pass through, "=" cells evaluate live,
 *  bad formulas degrade to their marker. */
export function evalCell(text: string, grid: string[][]): CellResult {
  if (!text.startsWith("=")) return { kind: "value", text };
  const res = evalFormula(text, grid);
  return res.ok ? { kind: "formula", text: formatNumber(res.value) } : { kind: "error", text: res.error };
}

/**
 * Rewrite one cell of a pipe-table block's markdown. row/col are 0-based
 * content-row indices (row 0 = the header row); the cell is rebuilt in the
 * same "| a | b |" style, preserving the line's leading whitespace and every
 * other line verbatim. A value containing "|" would split into two cells —
 * callers avoid it. A row outside the grid is a no-op.
 */
export function setTableCell(markdown: string, row: number, col: number, value: string): string {
  const lines = markdown.split("\n");
  const content: { line: string; idx: number }[] = [];
  lines.forEach((l, idx) => {
    if (l.trim().includes("|") && !isSepRow(cellsOf(l))) content.push({ line: l, idx });
  });
  const target = content[row];
  if (!target) return markdown;
  const lead = /^\s*/.exec(target.line)?.[0] ?? "";
  const cells = cellsOf(target.line);
  while (cells.length <= col) cells.push("");
  cells[col] = value;
  lines[target.idx] = lead + "|" + cells.map((c) => ` ${c} `).join("|") + "|";
  return lines.join("\n");
}