import { describe, expect, test } from "bun:test";
import { parseMarkdown, serializeMarkdown, type Block } from "../src/index.ts";

const stripIds = (blocks: Block[]): unknown =>
  JSON.parse(
    JSON.stringify(blocks, (_k, v) => (v && typeof v === "object" && "id" in (v as object) ? undefined : v)),
  );

const roundTrip = (blocks: Block[]): Block[] => parseMarkdown(serializeMarkdown(blocks));

describe("markdown parser", () => {
  test("headings h1-h4 + caption", () => {
    const blocks = parseMarkdown("# H1\n## H2\n### H3\n#### H4\nnormal\n");
    expect(blocks.map((b) => b.type)).toEqual(["text", "text", "text", "text", "text"]);
    const texts = blocks as Extract<Block, { type: "text" }>[];
    expect(texts[0]!.textStyle).toBe("h1");
    expect(texts[3]!.textStyle).toBe("h4");
    expect(texts[4]!.textStyle).toBeUndefined();
  });

  test("bullet / numbered / task lists with checked state", () => {
    const blocks = parseMarkdown("- a\n- b\n1. one\n2. two\n- [ ] open\n- [x] done\n");
    const t = blocks as Extract<Block, { type: "text" }>[];
    expect(t[0]!.listStyle).toBe("bullet");
    expect(t[0]!.markdown).toBe("a");
    expect(t[2]!.listStyle).toBe("numbered");
    expect(t[2]!.markdown).toBe("one");
    expect(t[4]!.listStyle).toBe("task");
    expect(t[4]!.checked).toBe(false);
    expect(t[5]!.listStyle).toBe("task");
    expect(t[5]!.checked).toBe(true);
  });

  test("toggle + flat indented children (idea semantics)", () => {
    const blocks = parseMarkdown("+ Toggle\n  - child\n    - grandchild\n");
    const t = blocks as Extract<Block, { type: "text" }>[];
    expect(t[0]!.listStyle).toBe("toggle");
    expect(t[1]!.indentationLevel).toBe(1);
    expect(t[2]!.indentationLevel).toBe(2);
    // flat: children are siblings, not nested content
    expect(blocks.length).toBe(3);
  });

  test("callout vs quote decorations", () => {
    const blocks = parseMarkdown("> [!callout] one\n> [!callout] two\n> quote\n");
    const t = blocks as Extract<Block, { type: "text" }>[];
    expect(t[0]!.decorations).toEqual(["callout"]);
    expect(t[1]!.decorations).toEqual(["callout"]);
    expect(t[2]!.decorations).toEqual(["quote"]);
  });

  test("divider line styles", () => {
    expect((parseMarkdown("---\n")[0] as { type: string; lineStyle?: string }).lineStyle).toBe("regular");
    expect((parseMarkdown("***\n")[0] as { type: string; lineStyle?: string }).lineStyle).toBe("strong");
    expect((parseMarkdown("___\n")[0] as { type: string; lineStyle?: string }).lineStyle).toBe("light");
  });

  test("fenced code: code, mermaid->diagram, diff", () => {
    const blocks = parseMarkdown("```ts\nconst x = 1\n```\n\n```mermaid\nflowchart LR; A-->B\n```\n\n```diff\n+ new\n- old\n```\n");
    expect(blocks[0]!.type).toBe("code");
    expect((blocks[0] as { language: string }).language).toBe("ts");
    expect(blocks[1]!.type).toBe("diagram");
    expect((blocks[1] as { mermaid: string }).mermaid).toBe("flowchart LR; A-->B");
    expect(blocks[2]!.type).toBe("diff");
  });

  test("math single-line and multi-line", () => {
    const a = parseMarkdown("$$E = mc^2$$\n");
    expect(a[0]!.type).toBe("math");
    expect((a[0] as { latex: string }).latex).toBe("E = mc^2");
    const b = parseMarkdown("$$\n\\int_0^1 x dx\n$$\n");
    expect((b[0] as { latex: string }).latex).toBe("\\int_0^1 x dx");
  });

  test("tables stored as markdown", () => {
    const blocks = parseMarkdown("| a | b |\n| --- | --- |\n| 1 | 2 |\n");
    expect(blocks[0]!.type).toBe("table");
    expect((blocks[0] as { markdown: string }).markdown).toContain("| 1 | 2 |");
  });

  test("bare url -> richUrl; directive richurl keeps title", () => {
    const a = parseMarkdown("https://example.com\n");
    expect(a[0]!.type).toBe("richUrl");
    expect((a[0] as { url: string }).url).toBe("https://example.com");
    const b = parseMarkdown("::richurl:https://example.com|idea::\n");
    expect((b[0] as { title: string }).title).toBe("idea");
  });

  test("image with and without caption", () => {
    const a = parseMarkdown("![logo](https://x/y.png)\n");
    expect(a[0]!.type).toBe("image");
    expect((a[0] as { altText?: string }).altText).toBe("logo");
    const b = parseMarkdown("::image:https://x/y.png|logo|my caption::\n");
    expect((b[0] as { caption: string }).caption).toBe("my caption");
  });

  test("LEON-exclusive directives: toc, status, progress, embed, file, video", () => {
    const blocks = parseMarkdown("::toc::\n::status:doing=In progress::\n::progress:65::\n::embed:https://e.com|Example::\n::file:report.pdf|https://x/r.pdf|application/pdf::\n::video:https://v.com/v.mp4::\n");
    expect(blocks[0]!.type).toBe("toc");
    expect(blocks[1]).toMatchObject({ type: "status", status: "doing", label: "In progress" });
    expect(blocks[2]).toMatchObject({ type: "progress", value: 65 });
    expect(blocks[3]).toMatchObject({ type: "embed", url: "https://e.com", title: "Example" });
    expect(blocks[4]).toMatchObject({ type: "file", fileName: "report.pdf", mimeType: "application/pdf" });
    expect(blocks[5]).toMatchObject({ type: "video", url: "https://v.com/v.mp4" });
  });

  test("page blocks nest content via indentation", () => {
    const blocks = parseMarkdown("::page:Sub page::\n  inside text\n  - [ ] nested task\n");
    const p = blocks[0] as Extract<Block, { type: "page" }>;
    expect(p.type).toBe("page");
    expect(p.title).toBe("Sub page");
    expect(p.content.length).toBe(2);
    expect(p.content[0]!.type).toBe("text");
    expect(p.content[1]).toMatchObject({ listStyle: "task" });
  });

  test("accordion with true nested children + open flag", () => {
    const closed = parseMarkdown(":::accordion Click me\n  hidden\n:::\n");
    const a0 = closed[0] as Extract<Block, { type: "accordion" }>;
    expect(a0.type).toBe("accordion");
    expect(a0.title).toBe("Click me");
    expect(a0.children.length).toBe(1);
    expect(a0.open).toBeFalsy();
    const open = parseMarkdown(":::accordion+ Open one\n  shown\n:::\n");
    expect((open[0] as Extract<Block, { type: "accordion" }>).open).toBe(true);
  });

  test("unknown blocks degrade, never crash", () => {
    const blocks = parseMarkdown('%%unknown:{"type":"whiteboard"}%%\n');
    expect(blocks[0]!.type).toBe("unknown");
    expect((blocks[0] as { raw: Record<string, unknown> }).raw.type).toBe("whiteboard");
  });

  test("indentation clamps to 0..5", () => {
    const blocks = parseMarkdown("        - deep\n"); // 8 spaces -> level 4
    expect((blocks[0] as { indentationLevel?: number }).indentationLevel).toBe(4);
  });

  test("consecutive plain lines merge into one paragraph block", () => {
    const blocks = parseMarkdown("line one\nline two\n\nother para\n");
    expect(blocks.length).toBe(2);
    expect((blocks[0] as { markdown: string }).markdown).toBe("line one\nline two");
  });

  test("inline markdown is opaque (passes through)", () => {
    const blocks = parseMarkdown("bold **and** [link](block://x) <highlight color=\"green\">hi</highlight>\n");
    expect((blocks[0] as { markdown: string }).markdown).toBe(
      'bold **and** [link](block://x) <highlight color="green">hi</highlight>',
    );
  });
});

describe("markdown serializer", () => {
  test("serializes every block type deterministically", () => {
    const md = serializeMarkdown([
      { id: "1", type: "text", markdown: "T", textStyle: "h2" },
      { id: "2", type: "text", markdown: "b", listStyle: "bullet" },
      { id: "3", type: "text", markdown: "t", listStyle: "task", checked: true },
      { id: "4", type: "text", markdown: "g", listStyle: "toggle" },
      { id: "5", type: "text", markdown: "c", decorations: ["callout"] },
      { id: "6", type: "text", markdown: "q", decorations: ["quote"] },
      { id: "7", type: "line", lineStyle: "regular" },
      { id: "8", type: "code", language: "ts", rawCode: "x" },
      { id: "9", type: "diagram", mermaid: "graph TD" },
      { id: "10", type: "diff", code: "+a", language: "diff" },
      { id: "11", type: "math", latex: "x^2" },
      { id: "12", type: "table", markdown: "| a |\n| --- |\n| 1 |" },
      { id: "13", type: "richUrl", url: "https://a.com" },
      { id: "14", type: "image", url: "https://a.com/i.png", altText: "i" },
      { id: "15", type: "toc" },
      { id: "16", type: "status", status: "done", label: "Done" },
      { id: "17", type: "progress", value: 42 },
      { id: "18", type: "embed", url: "https://e.com" },
      { id: "19", type: "file", fileName: "f.pdf", url: "https://f", mimeType: "application/pdf" },
      { id: "20", type: "video", url: "https://v" },
    ] as Block[]);
    const parsed = parseMarkdown(md);
    expect(parsed.length).toBe(20);
    expect(parsed[0]).toMatchObject({ type: "text", textStyle: "h2", markdown: "T" });
    expect(parsed[8]!.type).toBe("diagram");
    expect(parsed[15]).toMatchObject({ status: "done", label: "Done" });
    expect(parsed[16]).toMatchObject({ value: 42 });
  });

  test("accordion + page serialize with nesting", () => {
    const md = serializeMarkdown([
      {
        id: "a", type: "accordion", title: "A", open: true,
        children: [{ id: "a1", type: "text", markdown: "child" } as Block],
      },
      {
        id: "p", type: "page", title: "P", textStyle: "page",
        content: [{ id: "p1", type: "text", markdown: "inner" } as Block],
      },
    ] as Block[]);
    expect(md).toContain(":::accordion+ A");
    expect(md).toContain("::page:P::");
    const back = parseMarkdown(md);
    expect((back[0] as Extract<Block, { type: "accordion" }>).children.length).toBe(1);
    expect((back[1] as Extract<Block, { type: "page" }>).content.length).toBe(1);
  });

  test("round-trip is identity per type (ids regenerated)", () => {
    const blocks: Block[] = [
      { id: "1", type: "text", markdown: "para **with** inline" },
      { id: "2", type: "text", markdown: "h", textStyle: "h1", color: "#ff0000", font: "serif" },
      { id: "3", type: "text", markdown: "i", listStyle: "bullet", indentationLevel: 3 },
      { id: "4", type: "line", lineStyle: "pageBreak" },
      { id: "5", type: "code", language: "py", rawCode: "print(1)" },
      { id: "6", type: "math", latex: "\\alpha" },
      { id: "7", type: "richUrl", url: "https://t.com", title: "T", description: "d" },
      { id: "8", type: "image", url: "https://t.com/i.png", altText: "a", caption: "c" },
      { id: "9", type: "status", status: "blocked" },
      { id: "10", type: "progress", value: 0 },
      { id: "11", type: "embed", url: "https://e.com", title: "E" },
      { id: "12", type: "diff", code: "+x\n-y", language: "diff" },
      { id: "13", type: "collection", title: "C", items: [{ id: "i1", title: "x", properties: { k: "v" } }] },
    ] as Block[];
    expect(stripIds(roundTrip(blocks))).toEqual(stripIds(blocks));
  });

  test("serializer clamps indentationLevel to 0..5", () => {
    const md = serializeMarkdown([{ id: "1", type: "text", markdown: "x", indentationLevel: 9 } as Block]);
    expect(md.startsWith("        ")).toBe(true); // 5 * 2 spaces
    const back = parseMarkdown(md);
    expect((back[0] as { indentationLevel?: number }).indentationLevel).toBe(5);
  });
});
