import { describe, expect, test } from "bun:test";
import {
  parseMarkdown, serializeMarkdown, importLeonBlocks, importLeonDoc, toLeonBlocks,
  importPlainTextSearch, importVault, fromDate, documentFromJSON, documentToJSON,
  ALL_TYPES, EXCLUSIVE_TYPES, REGISTRY, isKnownType,
  type Block, type BlockType, type LeonBlockJson, type Doc, type WbElement,
} from "../src/index.ts";
import { readFileSync } from "node:fs";

const F = new URL("./fixtures/", import.meta.url).pathname;

describe("leon importer (REST block JSON shape)", () => {
  const leon = JSON.parse(readFileSync(F + "leon-doc.json", "utf8"));
  const blocks = importLeonBlocks(leon);

  test("imports 17 top-level blocks", () => {
    expect(blocks.length).toBe(17);
  });

  test("maps leon styles onto typed LEON blocks", () => {
    expect(blocks[0]).toMatchObject({ type: "text", textStyle: "h2", markdown: "Heading two" });
    expect(blocks[2]).toMatchObject({ type: "text", listStyle: "bullet" });
    expect(blocks[3]).toMatchObject({ type: "text", listStyle: "task" });
    expect(blocks[4]).toMatchObject({ type: "text", listStyle: "toggle" });
    expect(blocks[5]).toMatchObject({ indentationLevel: 1 });
    expect(blocks[6]).toMatchObject({ decorations: ["callout"] });
    expect(blocks[8]).toMatchObject({ type: "line", lineStyle: "regular" });
    expect(blocks[9]).toMatchObject({ type: "richUrl", url: "https://example.com", title: "idea" });
    expect(blocks[10]).toMatchObject({ type: "code", language: "ts" });
    expect(blocks[12]).toMatchObject({ type: "table" });
  });

  test("promotes mermaid code blocks to first-class diagrams", () => {
    expect(blocks[11]).toMatchObject({ type: "diagram", mermaid: "flowchart LR; A-->B" });
  });

  test("page blocks keep nested content", () => {
    const p = blocks[13] as Extract<Block, { type: "page" }>;
    expect(p.type).toBe("page");
    expect(p.title).toBe("Sub page");
    expect(p.content.length).toBe(1);
    expect(p.content[0]).toMatchObject({ type: "text", markdown: "inside" });
  });

  test("image blocks keep url + altText", () => {
    expect(blocks[14]).toMatchObject({ type: "image", url: "https://x/y.png", altText: "y" });
  });

  test("unknown leon types degrade to unknown blocks with raw payload", () => {
    expect(blocks[15]!.type).toBe("whiteboard");
    expect((blocks[15] as { elements: unknown[] }).elements).toEqual([]);
    expect(blocks[16]!.type).toBe("unknown");
    expect((blocks[16] as { raw: Record<string, unknown> }).raw.type).toBe("object");
  });

  test("ids are preserved when present", () => {
    expect(blocks[0]!.id).toBe("b1");
  });
});

describe("leon compatibility exporter", () => {
  const leon = JSON.parse(readFileSync(F + "leon-doc.json", "utf8"));
  const imported = importLeonBlocks(leon);
  const back = toLeonBlocks(imported);

  test("emits documented leon keys", () => {
    expect(back[0]).toMatchObject({ type: "text", textStyle: "h2", markdown: "Heading two" });
    expect(back[6]).toMatchObject({ type: "text", decorations: ["callout"] });
    expect(back[8]).toMatchObject({ type: "line", lineStyle: "regular" });
    expect(back[9]).toMatchObject({ type: "richUrl", url: "https://example.com" });
    expect(back[10]).toMatchObject({ type: "code", language: "ts", rawCode: "const x=1" });
    expect(back[12]).toMatchObject({ type: "table" });
  });

  test("toggle children export as flat siblings with indentationLevel (never nested)", () => {
    const toggleIdx = back.findIndex((b) => (b as { listStyle?: string }).listStyle === "toggle");
    expect(toggleIdx).toBeGreaterThanOrEqual(0);
    const child = back[toggleIdx + 1] as { indentationLevel?: number; listStyle?: string };
    expect(child.indentationLevel).toBe(1);
    expect(child.listStyle).toBeUndefined(); // sibling, not content
    expect((back[toggleIdx] as { content?: unknown }).content).toBeUndefined();
  });

  test("LEON-exclusive types map to closest leon shapes", () => {
    const doc: Doc = {
      id: "d1", title: "T", tags: [],
      blocks: [
        { id: "x1", type: "diagram", mermaid: "graph TD" },
        { id: "x2", type: "math", latex: "x^2" },
        { id: "x3", type: "embed", url: "https://e.com", title: "E" },
        { id: "x4", type: "accordion", title: "A", children: [{ id: "x4a", type: "text", markdown: "kid" }] },
        { id: "x5", type: "status", status: "doing", label: "Doing" },
        { id: "x6", type: "progress", value: 50 },
        { id: "x7", type: "toc" },
      ],
    };
    const out = toLeonBlocks(doc.blocks);
    expect(out[0]).toMatchObject({ type: "code", language: "mermaid", rawCode: "graph TD" });
    expect(out[1]).toMatchObject({ type: "code", language: "latex", rawCode: "x^2" });
    expect(out[2]).toMatchObject({ type: "richUrl", url: "https://e.com" });
    // accordion -> toggle + indented siblings
    expect(out[3]).toMatchObject({ type: "text", listStyle: "toggle" });
    expect(out[4]).toMatchObject({ type: "text", indentationLevel: 1, markdown: "kid" });
    // status/progress/toc -> re-importable directive text
    expect(out[5]!.type).toBe("text");
    expect(out[6]!.type).toBe("text");
    expect(out[7]!.type).toBe("text");
  });

  test("leon-JSON export is idempotent through import/export", () => {
    const again = toLeonBlocks(importLeonBlocks(back));
    expect(JSON.stringify(again)).toBe(JSON.stringify(back));
  });

  test("collection blocks import and re-export idempotently", () => {
    const wire: LeonBlockJson = {
      id: "col-1", type: "collection", markdown: "Collection",
      items: [{ id: "it-1", type: "collectionItem", title: "Item", properties: { status: "todo" }, markdown: "", content: [] }],
    };
    const blocks = importLeonBlocks(wire);
    expect(blocks[0]).toMatchObject({
      type: "collection", title: "Collection",
      items: [{ title: "Item", properties: { status: "todo" } }],
    });
    expect(JSON.stringify(toLeonBlocks(blocks))).toBe(JSON.stringify([wire]));
  });
});

describe("PlainTextSearch importer", () => {
  const json = JSON.parse(readFileSync(F + "vault/document_doc-demo-0001.json", "utf8"));
  const doc = importPlainTextSearch(json);

  test("title, tags, daily-note flag, NSDate conversion", () => {
    expect(doc.title).toBe("LEON demo");
    expect(doc.tags).toEqual(["demo", "type/app"]);
    expect(doc.isDailyNote).toBe(false);
    expect(doc.id).toBe("doc-demo-0001");
    expect(fromDate(795611491.249674).toISOString().startsWith("2026-03-19T11:11:31")).toBe(true);
    expect(doc.modified!.getUTCFullYear()).toBe(2026);
  });

  test("markdownContent parses to the full block inventory", () => {
    const counts: Record<string, number> = {};
    for (const b of doc.blocks) counts[b.type] = (counts[b.type] ?? 0) + 1;
    expect(counts.text).toBe(13);       // 3 headings/para + 3 bullets + 2 tasks + toggle + child + 2 callouts + quote
    expect(counts.line).toBe(1);
    expect(counts.code).toBe(1);
    expect(counts.math).toBe(1);
    expect(counts.table).toBe(1);
    expect(counts.richUrl).toBe(1);
    expect(counts.image).toBe(1);
    expect(counts.status).toBe(1);
    expect(counts.progress).toBe(1);
    expect(counts.toc).toBe(1);
    expect(counts.embed).toBe(3); // tweet + example link + Google Maps embed (CMP-64)
    expect(counts.audio).toBe(1); // voice-memo track (FEAT-55)
    expect(counts.drawing).toBe(2); // ink: good rect + broken payload (FEAT-54)
    expect(counts.whiteboard).toBe(2); // current board + legacy fixture (FEAT-37)
    expect(counts.accordion).toBe(1);
    expect(doc.blocks.length).toBe(33);
    const wbLegacy = doc.blocks.find((b) => b.type === "whiteboard" && b.legacy === true);
    expect(wbLegacy).toBeTruthy();
    expect((wbLegacy as { elements: unknown[] }).elements.length).toBe(2);
  });

  test("structural details survive import", () => {
    const acc = doc.blocks.find((b) => b.type === "accordion") as Extract<Block, { type: "accordion" }>;
    expect(acc.title).toBe("Click me");
    expect(acc.children.length).toBe(2);
    const st = doc.blocks.find((b) => b.type === "status") as { status: string; label?: string };
    expect(st).toMatchObject({ status: "doing", label: "In progress" });
    const pr = doc.blocks.find((b) => b.type === "progress") as { value: number };
    expect(pr.value).toBe(65);
    const emb = doc.blocks.find((b) => b.type === "embed" && (b as { url: string }).url === "https://example.com") as { url: string; title?: string };
    expect(emb).toMatchObject({ url: "https://example.com", title: "Example" });
  });
});

describe("vault importer", () => {
  const docs = importVault(F + "vault");

  test("imports every document_*.json", () => {
    expect(docs.length).toBe(3);
    expect(docs.map((d) => d.title)).toEqual(["LEON demo", "2026-12-17", "Plain doc"]);
  });

  test("daily note flagged", () => {
    expect(docs[1]!.isDailyNote).toBe(true);
    expect(docs[0]!.isDailyNote).toBe(false);
  });

  test("vault round-trips through native JSON", async () => {
    const { documentToJSON, documentFromJSON } = await import("../src/index.ts");
    const restored = docs.map((d) => documentFromJSON(JSON.parse(documentToJSON(d))));
    expect(JSON.stringify(restored)).toBe(JSON.stringify(docs));
  });
});

describe("registry", () => {
  test("every type in ALL_TYPES is registered with label+icon", () => {
    for (const t of ALL_TYPES) {
      const def = REGISTRY[t];
      expect(def, `missing registry entry: ${t}`).toBeTruthy();
      expect(def.label.length).toBeGreaterThan(0);
      expect(def.icon.length).toBeGreaterThan(0);
    }
  });

  test("EXCLUSIVE_TYPES are exactly the 8 LEON additions", () => {
    expect([...EXCLUSIVE_TYPES].sort()).toEqual(
      (["accordion", "diff", "diagram", "embed", "math", "progress", "status", "toc"] as BlockType[]).sort(),
    );
    for (const t of EXCLUSIVE_TYPES) expect(REGISTRY[t]!.exclusive).toBe(true);
  });

  test("isKnownType discriminates leon-only and junk types", () => {
    expect(isKnownType("text")).toBe(true);
    expect(isKnownType("math")).toBe(true);
    expect(isKnownType("whiteboard")).toBe(true);
    expect(isKnownType("objectList")).toBe(false);
    expect(isKnownType("banana")).toBe(false);
    expect(isKnownType("")).toBe(false);
  });

  test("leon-importable types all have a leonFallback or are leon-native", () => {
    for (const t of EXCLUSIVE_TYPES) {
      const def = REGISTRY[t]!;
      expect(typeof def.leonFallback === "string" || def.leonFallback === undefined).toBe(true);
    }
  });
});

describe("live idea docs (REST GET /blocks?id= shape, captured 2026-12-17)", () => {
  const F = new URL("./fixtures/leon-live/", import.meta.url).pathname;
  const goodRules = JSON.parse(readFileSync(F + "good-rules.json", "utf8")) as LeonBlockJson;
  const glbr = JSON.parse(readFileSync(F + "glbr.json", "utf8")) as LeonBlockJson;

  test("page root becomes the Doc; content becomes the flat block list", () => {
    const doc = importLeonDoc(goodRules);
    expect(doc.id).toBe("1DE92A9F-3A1B-4D15-857A-7820AF71BEB5");
    expect(doc.title).toBe("Good Rules");
    expect(doc.tags).toEqual([]);
    expect(doc.blocks.length).toBe(1);
    expect(doc.blocks[0]).toMatchObject({ type: "text", markdown: "" });
  });

  test("page styling is captured verbatim for the renderer", () => {
    expect(importLeonDoc(goodRules).styling).toMatchObject({
      fontFamily: "system",
      themeId: "default",
    });
    const styled = importLeonDoc(glbr);
    expect(styled.title).toBe("GLBR");
    expect(styled.blocks).toEqual([]);
    expect(styled.styling).toMatchObject({ fontFamily: "system-mono", themeId: "silent-night" });
  });

  test("live docs round-trip through native JSON (styling included)", () => {
    for (const raw of [goodRules, glbr]) {
      const d = importLeonDoc(raw);
      const restored = documentFromJSON(JSON.parse(documentToJSON(d)));
      expect(restored).toEqual(d);
      expect(restored.styling).toEqual(d.styling);
    }
  });
});

// CMP-51: the whiteboard element wire contract — every editor field must
// survive importLeonBlocks and the toLeonBlocks round-trip, and unknown
// kinds/shapes must degrade the way the normaliser promises.
describe("whiteboard element normaliser (CMP-51 fields)", () => {
  const wire: LeonBlockJson[] = [
    {
      id: "wb1",
      type: "whiteboard",
      elements: [
        { id: "e1", kind: "shape", shape: "diamond", x: 10, y: 20, w: 100, h: 60, fill: "#abc", stroke: "#def", strokeWidth: 3 },
        { id: "e2", kind: "connector", x: 0, y: 0, w: 0, h: 0, x2: 50, y2: 40, arrow: true },
        { id: "e3", kind: "draw", x: 1, y: 2, w: 10, h: 10, points: [1, 2, "3", 4.5, "x"] },
        { id: "e4", kind: "image", x: 5, y: 5, w: 80, h: 60, src: "data:image/png;base64,xx" },
        { id: "e5", kind: "frame", x: 0, y: 0, w: 300, h: 200, text: "Sprint" },
        { id: "e6", kind: "text", x: 9, y: 9, w: 100, h: 30, text: "hello" },
        { id: "e7", kind: "bogus", x: 0, y: 0, w: 10, h: 10 },
        { id: "e8", kind: "shape", shape: "hexagon", x: 0, y: 0, w: 10, h: 10 },
      ],
    },
  ];
  const elsOf = (blocks: Block[]) => (blocks[0] as { elements: WbElement[] }).elements;
  const blocks = importLeonBlocks(wire);

  test("every CMP-51 field survives normalisation", () => {
    const els = elsOf(blocks);
    expect(els).toHaveLength(8);
    expect(els[0]).toMatchObject({ kind: "shape", shape: "diamond", fill: "#abc", stroke: "#def", strokeWidth: 3 });
    expect(els[1]).toMatchObject({ kind: "connector", x2: 50, y2: 40, arrow: true });
    // asNumber is strict: numeric strings and junk drop out of points
    expect(els[2]).toMatchObject({ kind: "draw", points: [1, 2, 4.5] });
    expect(els[3]).toMatchObject({ kind: "image", src: "data:image/png;base64,xx" });
    expect(els[4]).toMatchObject({ kind: "frame", text: "Sprint" });
    expect(els[5]).toMatchObject({ kind: "text", text: "hello" });
  });

  test("BEH-05: groupId survives normalisation and the round-trip", () => {
    const w: LeonBlockJson[] = [
      {
        id: "wbg",
        type: "whiteboard",
        elements: [
          { id: "g1", kind: "note", x: 0, y: 0, w: 10, h: 10, groupId: "grp1" },
          { id: "g2", kind: "note", x: 0, y: 0, w: 10, h: 10, groupId: "grp1" },
        ],
      },
    ];
    const els = elsOf(importLeonBlocks(w));
    expect(els[0]?.groupId).toBe("grp1");
    expect(els[1]?.groupId).toBe("grp1");
    // toLeonBlocks serialises elements wholesale — the field survives too
    const out = toLeonBlocks(importLeonBlocks(w));
    const outEls = (out[0] as { elements: WbElement[] }).elements;
    expect(outEls.map((e) => e.groupId)).toEqual(["grp1", "grp1"]);
  });

  test("CMP-53: properties-panel fields survive normalisation and the round-trip", () => {
    const w: LeonBlockJson[] = [
      {
        id: "wbp",
        type: "whiteboard",
        elements: [
          { id: "p1", kind: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, opacity: 42, strokeStyle: "dashed", rotation: 12, sloppiness: "artist", edges: "round", link: "https://example.com" },
        ],
      },
    ];
    const els = elsOf(importLeonBlocks(w));
    expect(els[0]?.opacity).toBe(42);
    expect(els[0]?.strokeStyle).toBe("dashed");
    expect(els[0]?.rotation).toBe(12);
    expect(els[0]?.sloppiness).toBe("artist");
    expect(els[0]?.edges).toBe("round");
    expect(els[0]?.link).toBe("https://example.com");
    // toLeonBlocks serialises elements wholesale — every field survives too.
    const out = toLeonBlocks(importLeonBlocks(w));
    const outEls = (out[0] as { elements: WbElement[] }).elements;
    expect(outEls[0]?.opacity).toBe(42);
    expect(outEls[0]?.strokeStyle).toBe("dashed");
    expect(outEls[0]?.rotation).toBe(12);
    expect(outEls[0]?.sloppiness).toBe("artist");
    expect(outEls[0]?.edges).toBe("round");
    expect(outEls[0]?.link).toBe("https://example.com");
  });

  test("unknown kinds degrade to notes, unknown shapes drop", () => {
    const els = elsOf(blocks);
    expect(els[6]?.kind).toBe("note");
    expect(els[7]?.shape).toBeUndefined();
  });

  test("whiteboard elements round-trip through the wire", () => {
    const out = toLeonBlocks(blocks);
    expect(out[0]).toMatchObject({ id: "wb1", type: "whiteboard" });
    expect((out[0] as { elements: WbElement[] }).elements).toEqual(elsOf(blocks));
  });
});
