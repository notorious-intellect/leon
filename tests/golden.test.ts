// golden.test.ts — the fixture vault is the single source of truth:
// every vault doc must survive markdown round-trip exactly, the native JSON
// round-trip must be lossless, every LEON-exclusive type must have a golden
// sample in the fixtures, and the app's stress generator must be
// deterministic. Run from the repo root with `bun test`.

import { describe, expect, test } from "bun:test";
import {
  documentFromJSON, documentToJSON, EXCLUSIVE_TYPES, importVault, parseMarkdown, serializeMarkdown,
  type Block,
} from "../packages/leon-core/src/index.ts";
import { stressBlocks } from "../apps/leon-web/src/gen.ts";

const VAULT = new URL("../packages/leon-core/tests/fixtures/vault/", import.meta.url).pathname;

// Round-trip contract (markdown.test.ts: "round-trip is identity per type
// (ids regenerated)") — markdown carries no ids, so parse regenerates them.
// Strip ids deeply (accordion `children`, page `content`) and compare
// everything else.
const stripIds = (bs: readonly Block[]): unknown[] =>
  bs.map((b) => {
    const { id: _id, ...rest } = b;
    const out: Record<string, unknown> = { ...rest };
    for (const key of ["children", "content"] as const) {
      const v = out[key];
      if (Array.isArray(v)) out[key] = stripIds(v);
    }
    return out;
  });

describe("golden vault round-trip", () => {
  test("every fixture doc: serialize(parse(blocks)) === blocks (markdown identity)", () => {
    const docs = importVault(VAULT);
    expect(docs.length).toBe(3);
    for (const doc of docs) {
      const md = serializeMarkdown(doc.blocks);
      const again = parseMarkdown(md);
      expect(stripIds(again)).toEqual(stripIds(doc.blocks));
    }
  });

  test("native JSON round-trip preserves every doc", () => {
    for (const doc of importVault(VAULT)) {
      const back = documentFromJSON(JSON.parse(documentToJSON(doc)));
      expect(back).toEqual(doc);
    }
  });
});

describe("golden samples", () => {
  // §2 #4: every LEON-exclusive type (math, diagram, toc, status, progress,
  // accordion, diff, embed) has a golden sample in the fixture vault.
  test("all 8 LEON-exclusive types have a golden sample in the fixture vault", () => {
    const seen = new Set<string>();
    const walk = (bs: readonly Block[]): void => {
      for (const b of bs) {
        seen.add(b.type);
        const rec = b as unknown as Record<string, unknown>;
        for (const key of ["children", "content"] as const) {
          const v = rec[key];
          if (Array.isArray(v)) walk(v as readonly Block[]);
        }
      }
    };
    for (const doc of importVault(VAULT)) walk(doc.blocks);
    for (const t of EXCLUSIVE_TYPES) {
      expect(seen.has(t), `missing golden sample for exclusive type: ${t}`).toBe(true);
    }
  });
});

describe("stress generator", () => {
  test("1 000 blocks, deterministic across calls", () => {
    const a = stressBlocks(1000);
    const b = stressBlocks(1000);
    expect(a.length).toBe(1000);
    expect(stripIds(a)).toEqual(stripIds(b));
  });

  test("generated stress doc survives markdown round-trip", () => {
    const blocks = stressBlocks(200);
    expect(stripIds(parseMarkdown(serializeMarkdown(blocks)))).toEqual(stripIds(blocks));
  });
});