import { describe, expect, test } from "bun:test";
import { parseMarkdown, serializeMarkdown, type Block, type Doc } from "../src/index.ts";

// ---- seeded PRNG (mulberry32) ----
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

const WORDS = ["alpha", "beta", "gamma", "delta", "**bold**", "[link](block://x)", "<highlight color=\"green\">g</highlight>", "mixed case 42"];
let idc = 0;
const nid = () => `g${(idc++).toString(36)}`;

function genText(r: () => number, level: number): Block {
  const kind = pick(r, ["plain", "h1", "h2", "h3", "h4", "bullet", "numbered", "task", "toggle", "callout", "quote"] as const);
  const b: Record<string, unknown> = { id: nid(), type: "text", markdown: pick(r, WORDS), ...(level > 0 ? { indentationLevel: level } : {}) };
  if (kind.startsWith("h")) b.textStyle = kind;
  if (kind === "bullet") b.listStyle = "bullet";
  if (kind === "numbered") b.listStyle = "numbered";
  if (kind === "task") { b.listStyle = "task"; b.checked = r() < 0.5; }
  if (kind === "toggle") b.listStyle = "toggle";
  if (kind === "callout") b.decorations = ["callout"];
  if (kind === "quote") b.decorations = ["quote"];
  if (r() < 0.15) b.color = "#ff0000";
  if (r() < 0.15) b.font = pick(r, ["serif", "mono", "rounded"] as const);
  return b as unknown as Block;
}

function genBlock(r: () => number, level: number): Block {
  const t = pick(r, [
    "text", "text", "text", "line", "code", "table", "math", "diagram", "diff",
    "richUrl", "image", "toc", "status", "progress", "embed", "file", "video",
    "page", "accordion", "unknown",
  ] as const);
  const base = { id: nid(), ...(level > 0 ? { indentationLevel: level } : {}) };
  switch (t) {
    case "text": return genText(r, level);
    case "line": return { ...base, type: "line", lineStyle: pick(r, ["regular", "strong", "light", "pageBreak"] as const) } as Block;
    case "code": return { ...base, type: "code", language: pick(r, ["ts", "py", "go"] as const), rawCode: `x${int(r, 1, 9)}\n` } as Block;
    case "table": return { ...base, type: "table", markdown: `| a | b |\n| --- | --- |\n| ${int(r, 1, 9)} | 2 |` } as Block;
    case "math": return { ...base, type: "math", latex: pick(r, ["x^2", "\\int_0^1", "a_b"]) } as Block;
    case "diagram": return { ...base, type: "diagram", mermaid: "flowchart LR; A-->B" } as Block;
    case "diff": return { ...base, type: "diff", code: "+add\n-del", language: "diff" } as Block;
    case "richUrl": {
      const b: Record<string, unknown> = { ...base, type: "richUrl", url: "https://t.com" };
      if (r() < 0.5) b.title = "T";
      if (r() < 0.3) b.description = "d";
      return b as unknown as Block;
    }
    case "image": {
      const b: Record<string, unknown> = { ...base, type: "image", url: "https://t.com/i.png" };
      if (r() < 0.7) b.altText = "alt";
      if (r() < 0.3) b.caption = "cap";
      return b as unknown as Block;
    }
    case "toc": return { ...base, type: "toc" } as Block;
    case "status": return { ...base, type: "status", status: pick(r, ["todo", "doing", "done", "blocked"] as const), ...(r() < 0.7 ? { label: "Lbl" } : {}) } as Block;
    case "progress": return { ...base, type: "progress", value: int(r, 0, 100) } as Block;
    case "embed": return { ...base, type: "embed", url: "https://e.com", ...(r() < 0.5 ? { title: "E" } : {}) } as Block;
    case "file": return { ...base, type: "file", fileName: "f.pdf", url: "https://f", mimeType: "application/pdf" } as Block;
    case "video": return { ...base, type: "video", url: "https://v" } as Block;
    case "page": {
      const kids = int(r, 0, 2);
      const content: Block[] = [];
      for (let i = 0; i < kids; i++) content.push(genText(r, 0));
      return { ...base, type: "page", title: pick(r, ["P", "Sub page"]), textStyle: pick(r, ["page", "card"] as const), content } as Block;
    }
    case "accordion": {
      const kids = int(r, 0, 2);
      const children: Block[] = [];
      for (let i = 0; i < kids; i++) children.push(genText(r, 0));
      return { ...base, type: "accordion", title: "A", open: r() < 0.5, children } as Block;
    }
    case "unknown": return { ...base, type: "unknown", raw: { type: pick(r, ["whiteboard", "objectList", "collection"] as const) } } as Block;
  }
}

function genDoc(r: () => number): Doc {
  const blocks: Block[] = [];
  const n = int(r, 0, 25);
  for (let i = 0; i < n; i++) {
    const b = genBlock(r, int(r, 0, 3));
    blocks.push(b);
    // toggle children: flat siblings at level+1 (leon semantics)
    if ((b as { listStyle?: string }).listStyle === "toggle" && (b as { indentationLevel?: number }).indentationLevel! < 4 && r() < 0.6) {
      blocks.push(genText(r, (b as { indentationLevel?: number }).indentationLevel! + 1));
    }
  }
  return { id: nid(), title: pick(r, ["T", "Doc #1", "Ünïcode ✓"]), tags: r() < 0.5 ? ["a", "b/c"] : [], blocks };
}

const sortKeys = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) o[k] = sortKeys((v as Record<string, unknown>)[k]);
    return o;
  }
  return v;
};
const stripIds = (v: unknown): unknown =>
  JSON.parse(JSON.stringify(v, (k, val) => (k === "id" ? undefined : val)));
const canon = (v: unknown) => JSON.stringify(sortKeys(stripIds(v)));

describe("property: markdown round-trip", () => {
  test("serialize -> parse is identity over 1 000 generated docs", () => {
    const r = rng(20261217);
    for (let i = 0; i < 1000; i++) {
      const doc = genDoc(r);
      const md = serializeMarkdown(doc.blocks);
      const back = parseMarkdown(md);
      expect(canon(back), `doc ${i} mismatch\nMD:\n${md}`).toEqual(canon(doc.blocks));
    }
  });

  test("leon import -> leon export -> import is stable over generated docs", () => {
    // (leon compat stability lives in leon.test.ts; here: parse/serialize never throws)
    const r = rng(777);
    for (let i = 0; i < 1000; i++) {
      const doc = genDoc(r);
      const md = serializeMarkdown(doc.blocks);
      expect(() => parseMarkdown(md)).not.toThrow();
      // second round-trip is a fixed point
      const md2 = serializeMarkdown(parseMarkdown(md));
      expect(md2).toBe(md);
    }
  });
});

describe("property: mutations keep invariants", () => {
  test("random mutations: invariants hold, round-trip survives", () => {
    const r = rng(31337);
    const doc = genDoc(r);
    for (let op = 0; op < 500; op++) {
      if (doc.blocks.length === 0) { doc.blocks.push(genBlock(r, 0)); continue; }
      const i = int(r, 0, doc.blocks.length - 1);
      const b = doc.blocks[i]!;
      const what = int(r, 0, 5);
      if (what === 0 && b.type === "text") {
        (b as { markdown: string }).markdown = pick(r, WORDS);
      } else if (what === 1) {
        (b as { indentationLevel?: number }).indentationLevel = int(r, 0, 9); // out of range on purpose
      } else if (what === 2 && b.type === "progress") {
        (b as { value: number }).value = int(r, 0, 100);
      } else if (what === 3) {
        doc.blocks.splice(i, 1);
      } else if (what === 4) {
        doc.blocks.splice(i, 0, genBlock(r, int(r, 0, 3)));
      } else if (b.type === "text" && (b as { checked?: boolean }).checked !== undefined) {
        (b as { checked: boolean }).checked = !((b as { checked: boolean }).checked);
      }
      // invariant: serialize never throws, parse never throws
      const md = serializeMarkdown(doc.blocks);
      const back = parseMarkdown(md);
      // invariant: indentation clamped to 0..5 after parse
      for (const nb of back) {
        const lvl = (nb as { indentationLevel?: number }).indentationLevel;
        if (lvl !== undefined) expect(lvl).toBeGreaterThanOrEqual(0);
        if (lvl !== undefined) expect(lvl).toBeLessThanOrEqual(5);
      }
      // fixed point: serializing the re-parsed doc equals the first serialization
      expect(serializeMarkdown(back)).toBe(md);
    }
  });
});
