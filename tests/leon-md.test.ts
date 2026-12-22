// leon-md.test.ts — the idea text-fragment renderer (apps/leon-web
// leon-md.ts): callouts, highlights, headings, lists, quotes, inline marks.
// Also sweeps the committed live-space snapshot: no wire markup may survive
// into the rendered HTML of any real text block.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inlineMarkdown, renderLeonFragment, serializeEdited } from "../apps/leon-web/src/leon-md.ts";

describe("leon-md fragment renderer", () => {
  test("callout wrapper becomes a card with parsed inner content", () => {
    const html = renderLeonFragment('<callout>## Title <highlight color="gradient-blue">x</highlight></callout>');
    expect(html).toContain('<div class="callout">');
    expect(html).toContain("<h2>Title");
    expect(html).toContain('hl-gradient-blue');
    expect(html).not.toContain("<callout>");
    expect(html).not.toContain("<highlight");
  });

  test("multi-line callout with a nested quote", () => {
    const html = renderLeonFragment('<callout>> Did you know?\n> Yes it did.</callout>');
    expect(html).toContain('<div class="callout">');
    expect(html).toContain("<blockquote>");
    expect(html).toContain("Did you know?");
    expect(html).toContain("Yes it did.");
  });

  test("headings, both list kinds, quotes, inline marks", () => {
    const html = renderLeonFragment(
      "### Heading\n\n- a\n- b\n\n1. x\n2. y\n\n> quoted\n\n**b** *i* `c` [l](https://e.com)",
    );
    expect(html).toContain("<h3>Heading</h3>");
    expect(html).toContain("<ul><li>a</li><li>b</li></ul>");
    expect(html).toContain("<ol><li>x</li><li>y</li></ol>");
    expect(html).toContain("<blockquote><p>quoted</p></blockquote>");
    expect(html).toContain("<strong>b</strong>");
    expect(html).toContain("<em>i</em>");
    expect(html).toContain("<code>c</code>");
    expect(html).toContain('<a href="https://e.com">l</a>');
  });

  test("escapes stray HTML but keeps highlight spans", () => {
    const out = inlineMarkdown('<highlight color="blue">b</highlight> & <script>x</script>');
    expect(out).toContain("<span");
    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain("<script>");
  });

  test("subscript & superscript shortcuts render inline marks", () => {
    expect(inlineMarkdown("H$$_2$$O and x$$^2$$")).toBe("H<sub>2</sub>O and x<sup>2</sup>");
  });

  test("sub/sup content stays escaped, single-token only", () => {
    expect(inlineMarkdown("$$_<b>2$$")).toBe("<sub>&lt;b&gt;2</sub>");
    // whitespace ends the mark — prose "$$ and $$" must not merge across it
    expect(inlineMarkdown("$$ x $$")).toBe("$$ x $$");
  });

  test("serializeEdited inverts the renderer, sub/sup included", () => {
    const el = (tagName: string, kids: (Element | string)[]): Element =>
      ({
        tagName,
        nodeType: 1,
        childNodes: kids.map((k) =>
          typeof k === "string" ? { nodeType: 3, nodeValue: k } : k,
        ),
        getAttribute: () => null,
      }) as unknown as Element;
    const dom = el("DIV", ["H", el("SUB", ["2"]), "O · x", el("SUP", ["2"])]);
    expect(serializeEdited(dom)).toBe("H$$_2$$O · x$$^2$$");
    expect(serializeEdited(el("DIV", [el("STRONG", ["b"]), " ", el("EM", ["i"])]))).toBe("**b** *i*");
    expect(serializeEdited(el("DIV", ["a", el("BR", []), "b"]))).toBe("a\nb");
  });

  test("every real text block in the live snapshot renders without raw markup", () => {
    const snap = JSON.parse(
      readFileSync(new URL("../apps/leon-web/public/leon-live.json", import.meta.url).pathname, "utf8"),
    ) as { docs: { title: string; block: { content?: unknown } }[] };
    type Node = { type?: string; markdown?: string; content?: Node[]; children?: Node[] };
    const walk = (nodes: Node[] | undefined, fn: (n: Node) => void) => {
      for (const n of nodes ?? []) {
        fn(n);
        walk(n.content, fn);
        walk(n.children, fn);
      }
    };
    let checked = 0;
    for (const d of snap.docs) {
      walk(d.block.content as Node[] | undefined, (n) => {
        if (n.type !== "text" || typeof n.markdown !== "string") return;
        const out = renderLeonFragment(n.markdown);
        expect(out).not.toContain("<callout>");
        expect(out).not.toContain("<highlight");
        expect(out).not.toContain("</highlight>");
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(300); // the space is mostly text blocks
  });
});